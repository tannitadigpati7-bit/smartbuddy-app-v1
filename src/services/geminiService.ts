/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, Modality, Type } from "@google/genai";
import { UserConstraints, Message, NegotiationStatus } from "../types";
import { SAMEER_VOICE } from "../constants";
import { db } from "../firebase";
import { doc, getDoc, setDoc, collection, addDoc, serverTimestamp, updateDoc, arrayUnion, increment } from "firebase/firestore";

// ============================================================
// API KEY RESOLUTION
// ============================================================
// Priority:
// 1. VITE_GEMINI_API_KEY from .env.local (if it starts with AIza)
// 2. The Firebase project API key (from firebase-applet-config.json)
//    Both are from the same GCP project, so this works.
// 3. Hardcoded fallback

const resolveApiKey = (): string => {
  const manualKey = typeof window !== 'undefined' ? localStorage.getItem('MANUAL_GEMINI_KEY') : null;
  const envKey = (import.meta as any).env?.VITE_GEMINI_API_KEY as string | undefined;
  
  if (typeof window !== 'undefined') {
    console.log("🛠️ Key Detection [Env]:", envKey ? "Present" : "Missing");
    console.log("🛠️ Key Detection [Manual]:", manualKey ? "Present" : "Missing");
    (window as any).__GEMINI_KEY_STATUS__ = { 
      found: (envKey?.startsWith('AIza') || manualKey?.startsWith('AIza')),
      source: manualKey ? 'manual' : (envKey ? 'env' : 'none')
    };
  }

  if (manualKey?.startsWith('AIza')) return manualKey;
  if (envKey?.startsWith('AIza')) return envKey;

  return "AIzaSyAP41k2nYkITdiDJo08IVq0I4kgoLmG-c4";
};

const apiKey = resolveApiKey();

// Initialize the SDK — this will NOT crash now because we always have an AIza key
// Initialize the SDK
export const ai = new GoogleGenAI({ apiKey });

/**
 * Smart Retry Helper for API calls
 * Handles 429 Rate Limits with Exponential Backoff + Jitter
 */
async function callWithRetry(fn: () => Promise<any>, retries = 3, delay = 2000): Promise<any> {
  try {
    return await fn();
  } catch (error: any) {
    const isRateLimit = error.message?.includes("429") || error.message?.includes("RESOURCE_EXHAUSTED");
    if (isRateLimit && retries > 0) {
      // Look for Google's suggested retry delay in the error body
      let waitTime = delay;
      try {
        const errorBody = JSON.parse(error.message.substring(error.message.indexOf('{')));
        if (errorBody.error?.details?.[0]?.retryDelay) {
          const delayStr = errorBody.error.details[0].retryDelay;
          waitTime = parseInt(delayStr) * 1000 || delay;
        }
      } catch (e) {}

      console.warn(`⏳ API Rate Limit Hit. Retrying in ${waitTime/1000}s... (Retries left: ${retries})`);
      await new Promise(r => setTimeout(r, waitTime + Math.random() * 500));
      return callWithRetry(fn, retries - 1, delay * 2);
    }
    throw error;
  }
}

export async function generateSpeech(text: string): Promise<string | null> {
  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Generate audio for this transcript: ${text}` }] }],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: "Charon" },
          },
        },
      }
    });

    return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
  });
}

export async function getVendorMemory(phone: string) {
  if (!phone) return null;
  try {
    const vendorDoc = await getDoc(doc(db, "vendors", phone));
    if (vendorDoc.exists()) {
      return vendorDoc.data();
    }
  } catch (error) {
    console.error("Error fetching vendor memory:", error);
  }
  return null;
}

export async function saveCallToMemory(
  constraints: UserConstraints,
  status: NegotiationStatus,
  feedback?: string
) {
  const phone = status.vendor_phone || "unknown";
  try {
    // Save call record
    await addDoc(collection(db, "calls"), {
      vendorPhone: phone,
      timestamp: serverTimestamp(),
      summary: status.reasoning || "No summary",
      status: status.status,
      finalPrice: status.final_price || null,
      userFeedback: feedback || null,
      constraints
    });

    // Update vendor memory
    const vendorRef = doc(db, "vendors", phone);
    const vendorSnap = await getDoc(vendorRef);

    if (vendorSnap.exists()) {
      await updateDoc(vendorRef, {
        lastInteraction: serverTimestamp(),
        totalCalls: increment(1),
        averageAttitude: status.vendor_attitude || vendorSnap.data().averageAttitude,
        pastQuotes: arrayUnion({
          service: constraints.serviceType,
          price: status.final_price || 0,
          date: new Date().toISOString()
        })
      });
    } else {
      await setDoc(vendorRef, {
        name: status.vendor_name || "Unknown",
        phone: phone,
        lastInteraction: serverTimestamp(),
        totalCalls: 1,
        averageAttitude: status.vendor_attitude || "Unknown",
        pastQuotes: [{
          service: constraints.serviceType,
          price: status.final_price || 0,
          date: new Date().toISOString()
        }]
      });
    }
  } catch (error) {
    console.error("Error saving to memory:", error);
  }
}

export async function chatWithAgent(
  constraints: UserConstraints,
  history: Message[],
  memory?: any
): Promise<{ response: string; brain: NegotiationStatus }> {
  try {
    const memoryContext = memory ? `
    ## VENDOR MEMORY (PAST INTERACTIONS)
    - Total Calls: ${memory.totalCalls}
    - Last Interaction: ${memory.lastInteraction?.toDate ? memory.lastInteraction.toDate().toLocaleString() : 'Unknown'}
    - Past Quotes: ${JSON.stringify(memory.pastQuotes || [])}
    - Notes: ${memory.notes || 'None'}
    - Previous Attitude: ${memory.averageAttitude || 'Unknown'}
    
    Use this memory to personalize the conversation. If you've spoken before, acknowledge it naturally (e.g., "Last time we spoke about...").
    ` : "";

    // Filter out system messages from history and combine them into a single instruction
    const systemMessages = history.filter(m => m.role === 'system').map(m => m.content).join("\n");
    const chatHistory = history.filter(m => m.role !== 'system');

    // Ensure alternating roles for Gemini
    const contents: any[] = [];
    chatHistory.forEach((m) => {
      const role = m.role === 'assistant' ? 'model' : 'user';
      if (contents.length > 0 && contents[contents.length - 1].role === role) {
        contents[contents.length - 1].parts[0].text += "\n" + m.content;
      } else {
        contents.push({ role, parts: [{ text: m.content }] });
      }
    });

    const response = await callWithRetry(() => ai.models.generateContent({
      model: "gemini-2.0-flash-lite",
      contents,
      config: {
        systemInstruction: `You are the brain of SameerSays v3.0. 
        You are a high-level Procurement Expert and Professional Negotiator.
        
        TASK: Extract the current negotiation status and details from the conversation history.
        
        CLIENT CONSTRAINTS:
        - Name: ${constraints.userName}
        - Service: ${constraints.serviceType}
        - Max Budget: ₹${constraints.maxBudget}
        - Location: ${constraints.location}
        - Preferred Date: ${constraints.preferredDate}
        - Preferred Time: ${constraints.preferredTime}
        - Basis: ${constraints.serviceBasis}
        - Duration: ${constraints.durationValue}
        
        ${memoryContext}
        
        ${systemMessages ? `ADDITIONAL INSTRUCTIONS: ${systemMessages}` : ""}
        
        JSON OUTPUT REQUIREMENTS:
        - status: 'Calling', 'Connected', 'Negotiating', 'Approved', 'Failed', 'Call Back Later'
        - vendor_name: Extract the name if mentioned, otherwise "Unknown"
        - vendor_phone: Extract the phone if mentioned, otherwise "Unknown"
        - final_price: The agreed price as a number. If not agreed, use 0.
        - appointment_date: Agreed date, otherwise "TBD"
        - appointment_time: Agreed time, otherwise "TBD"
        - payment_method: "Cash", "UPI", or "TBD"
        - service_basis: "Hourly", "Daily", "Monthly", or "TBD"
        - duration: Agreed duration, otherwise "TBD"
        - key_takeaways: Array of 2-3 strings summarizing the deal.
        - vendor_attitude: Brief description of vendor's tone.
        - discount: Extract the total discount amount negotiated, otherwise 0.
        - reasoning: Why you chose this status.
        - response: A 1-sentence summary for the client.
        
        CRITICAL: If the conversation has reached a positive conclusion, set status to 'Approved' and fill in all details.`,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            response: { type: Type.STRING },
            brain: {
              type: Type.OBJECT,
              properties: {
                status: { type: Type.STRING, enum: ['Calling', 'Connected', 'Negotiating', 'Approved', 'Failed', 'Call Back Later'] },
                vendor_name: { type: Type.STRING },
                vendor_phone: { type: Type.STRING },
                final_price: { type: Type.NUMBER },
                appointment_date: { type: Type.STRING },
                appointment_time: { type: Type.STRING },
                payment_method: { type: Type.STRING },
                service_basis: { type: Type.STRING },
                duration: { type: Type.STRING },
                key_takeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
                vendor_attitude: { type: Type.STRING },
                discount: { type: Type.NUMBER },
                reasoning: { type: Type.STRING },
                next_step: { type: Type.STRING },
                detailed_logs: { type: Type.ARRAY, items: { type: Type.STRING } },
                phase: { type: Type.STRING, enum: ['INTRODUCTION', 'NEGOTIATION', 'CLOSING', 'CUSTOMER_SUMMARY'] }
              },
              required: ['status', 'reasoning', 'vendor_name', 'vendor_phone', 'final_price', 'appointment_date', 'appointment_time', 'duration', 'service_basis']
            }
          },
          required: ['response', 'brain']
        }
      }
    }));

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from AI. This might be an API key or quota issue.");
    }

    try {
      // Clean the response text in case the model added markdown code blocks
      const cleanJson = text.replace(/```json\n?|```/g, '').trim();
      const data = JSON.parse(cleanJson);
      return data;
    } catch (parseError) {
      console.error("JSON Parse Error:", parseError, "Original text:", text);
      throw new Error("Invalid JSON response from AI");
    }
  } catch (error: any) {
    console.error("Chat Error:", error);

    let userFriendlyReason = "Updating status...";
    if (error.message?.includes("429") || error.message?.includes("quota") || error.message?.includes("RESOURCE_EXHAUSTED")) {
      userFriendlyReason = "Sameer is thinking hard! (Quota limit reached, retrying shortly...)";
    } else if (error.message) {
      userFriendlyReason = "Sameer is analyzing the situation...";
    }

    return {
      response: "I'm analyzing the conversation details...",
      brain: {
        status: 'Negotiating',
        reasoning: userFriendlyReason,
        phase: 'NEGOTIATION'
      }
    };
  }
}
