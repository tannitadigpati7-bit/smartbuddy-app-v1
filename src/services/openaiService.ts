import { UserConstraints, Message, NegotiationStatus } from "../types";
import { db } from "../firebase";
import { doc, getDoc, setDoc, collection, addDoc, serverTimestamp, updateDoc, arrayUnion, increment } from "firebase/firestore";

const OPENAI_REALTIME_URL = "wss://api.openai.com/v1/realtime";
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";

const resolveApiKey = (): string => {
  let manualKey = typeof window !== "undefined" ? localStorage.getItem("MANUAL_OPENAI_KEY") : null;
  const envKey = (import.meta as any).env?.VITE_OPENAI_API_KEY as string | undefined;

  if (!envKey && !manualKey && typeof window !== "undefined") {
    const key = window.prompt("Please enter your OpenAI API Key to start SameerSays:");
    if (key && key.trim() !== "") {
      localStorage.setItem("MANUAL_OPENAI_KEY", key.trim());
      manualKey = key.trim();
    }
  }

  const selected = manualKey?.trim() || envKey?.trim() || "";

  if (typeof window !== "undefined") {
    (window as any).__OPENAI_KEY_STATUS__ = {
      found: selected.startsWith("sk-"),
      source: manualKey ? "manual" : envKey ? "env" : "none",
    };
  }

  if (!selected.startsWith("sk-")) {
    throw new Error("Missing valid OpenAI API key. Set VITE_OPENAI_API_KEY or provide a key in the prompt.");
  }

  return selected;
};

const apiKey = resolveApiKey();

type LiveCallbacks = {
  onopen?: () => void;
  onmessage?: (message: any) => void;
  onclose?: (event: CloseEvent) => void;
  onerror?: (error: Event | Error) => void;
};

type LiveConnectArgs = {
  model?: string;
  config?: any;
  callbacks?: LiveCallbacks;
};

class OpenAILiveSession {
  private ws: WebSocket;
  private callbacks?: LiveCallbacks;

  constructor(ws: WebSocket, callbacks?: LiveCallbacks) {
    this.ws = ws;
    this.callbacks = callbacks;
  }

  sendRealtimeInput(payload: any) {
    if (this.ws.readyState !== WebSocket.OPEN) return;

    if (Array.isArray(payload)) {
      for (const chunk of payload) {
        if (chunk?.data) {
          this.ws.send(
            JSON.stringify({
              type: "input_audio_buffer.append",
              audio: chunk.data,
            })
          );
        }
      }
      return;
    }

    if (payload?.text) {
      this.ws.send(
        JSON.stringify({
          type: "conversation.item.create",
          item: {
            type: "message",
            role: "user",
            content: [{ type: "input_text", text: payload.text }],
          },
        })
      );
      this.ws.send(JSON.stringify({ type: "response.create" }));
    }
  }

  sendClientContent(payload: any) {
    const text = payload?.turns?.map((t: any) => t?.parts?.map((p: any) => p?.text || "").join(" ")).join("\n");
    if (!text) return;
    this.sendRealtimeInput({ text });
  }

  close() {
    this.ws.close();
  }
}

export const ai = {
  live: {
    connect: ({ model, config, callbacks }: LiveConnectArgs) => {
      return new Promise<OpenAILiveSession>((resolve, reject) => {
        const selectedModel = model || "gpt-4o-realtime-preview";
        const ws = new WebSocket(
          `${OPENAI_REALTIME_URL}?model=${encodeURIComponent(selectedModel)}`,
          ["realtime", `openai-insecure-api-key.${apiKey}`, "openai-beta.realtime-v1"]
        );

        ws.onopen = () => {
          callbacks?.onopen?.();
          ws.send(
            JSON.stringify({
              type: "session.update",
              session: {
                instructions: config?.systemInstruction?.parts?.[0]?.text || "",
                voice: "alloy",
                modalities: ["text", "audio"],
                input_audio_format: "pcm16",
                output_audio_format: "pcm16",
                turn_detection: { type: "server_vad" },
              },
            })
          );
          resolve(new OpenAILiveSession(ws, callbacks));
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);

            if (data.type === "session.created" || data.type === "session.updated") {
              callbacks?.onmessage?.({ setupComplete: true });
              return;
            }

            if (data.type === "input_audio_buffer.speech_started") {
              callbacks?.onmessage?.({ serverContent: { interrupted: true } });
              return;
            }

            if (data.type === "conversation.item.input_audio_transcription.completed" && data.transcript) {
              callbacks?.onmessage?.({
                serverContent: { inputTranscription: { text: data.transcript } },
              });
              return;
            }

            if (data.type === "response.audio.delta" && data.delta) {
              callbacks?.onmessage?.({
                serverContent: { modelTurn: { parts: [{ inlineData: { data: data.delta } }] } },
              });
              return;
            }

            if ((data.type === "response.output_text.delta" || data.type === "response.text.delta") && data.delta) {
              callbacks?.onmessage?.({
                serverContent: { modelTurn: { parts: [{ text: data.delta }] } },
              });
              return;
            }

            if (data.type === "response.done") {
              callbacks?.onmessage?.({ serverContent: { turnComplete: true } });
            }
          } catch (e) {
            console.error("Realtime message parse error:", e);
          }
        };

        ws.onerror = (error) => {
          callbacks?.onerror?.(error);
          reject(new Error("Failed to connect to OpenAI Realtime"));
        };
        ws.onclose = (event) => callbacks?.onclose?.(event);
      });
    },
  },
};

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
    await addDoc(collection(db, "calls"), {
      vendorPhone: phone,
      timestamp: serverTimestamp(),
      summary: status.reasoning || "No summary",
      status: status.status,
      finalPrice: status.final_price || null,
      userFeedback: feedback || null,
      constraints,
    });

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
          date: new Date().toISOString(),
        }),
      });
    } else {
      await setDoc(vendorRef, {
        name: status.vendor_name || "Unknown",
        phone: phone,
        lastInteraction: serverTimestamp(),
        totalCalls: 1,
        averageAttitude: status.vendor_attitude || "Unknown",
        pastQuotes: [
          {
            service: constraints.serviceType,
            price: status.final_price || 0,
            date: new Date().toISOString(),
          },
        ],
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
  const memoryContext = memory
    ? `Vendor memory:\nTotal calls: ${memory.totalCalls || 0}\nPast quotes: ${JSON.stringify(memory.pastQuotes || [])}\nNotes: ${memory.notes || "None"}`
    : "No prior vendor memory.";

  const systemMessages = history.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const chatHistory = history.filter((m) => m.role !== "system").map((m) => ({
    role: m.role,
    content: m.content,
  }));

  try {
    const result = await fetch(OPENAI_CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              `You are the brain of SameerSays and must output strict JSON with shape {response, brain}.\n` +
              `Client constraints: ${JSON.stringify(constraints)}\n${memoryContext}\n${systemMessages}`,
          },
          ...chatHistory,
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "sameersays_brain",
            strict: true,
            schema: {
              type: "object",
              properties: {
                response: { type: "string" },
                brain: {
                  type: "object",
                  properties: {
                    status: {
                      type: "string",
                      enum: ["Calling", "Connected", "Negotiating", "Approved", "Failed", "Call Back Later"],
                    },
                    vendor_name: { type: "string" },
                    vendor_phone: { type: "string" },
                    final_price: { type: "number" },
                    appointment_date: { type: "string" },
                    appointment_time: { type: "string" },
                    payment_method: { type: "string" },
                    service_basis: { type: "string" },
                    duration: { type: "string" },
                    key_takeaways: { type: "array", items: { type: "string" } },
                    vendor_attitude: { type: "string" },
                    discount: { type: "number" },
                    reasoning: { type: "string" },
                    next_step: { type: "string" },
                    detailed_logs: { type: "array", items: { type: "string" } },
                    phase: {
                      type: "string",
                      enum: ["INTRODUCTION", "NEGOTIATION", "CLOSING", "CUSTOMER_SUMMARY"],
                    },
                  },
                  required: ["status", "reasoning"],
                  additionalProperties: false,
                },
              },
              required: ["response", "brain"],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    if (!result.ok) {
      throw new Error(`OpenAI request failed: ${result.status}`);
    }

    const data = await result.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty response from OpenAI");
    return JSON.parse(content);
  } catch (error: any) {
    console.error("Chat Error:", error);
    return {
      response: "I'm analyzing the conversation details...",
      brain: {
        status: "Negotiating",
        reasoning: "Sameer is analyzing the situation...",
        phase: "NEGOTIATION",
      },
    };
  }
}
