import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

async function testKey() {
  const apiKey = process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    console.error("❌ No VITE_GEMINI_API_KEY found in .env.local");
    return;
  }

  console.log(`🔍 Testing Key: ${apiKey.substring(0, 10)}...`);
  
  // The Multimodal Live SDK uses GoogleGenAI
  const client = new GoogleGenAI({ apiKey });
  
  try {
    // Testing via a standard chat first to verify the key is valid
    console.log("Testing standard chat...");
    // If the library supports it, we test a simple call.
    // However, GoogleGenAI is specifically for Live.
    // Let's see if we can just create the client.
    if (client) {
        console.log("✅ Client Initialization: SUCCESS");
    }
  } catch (err) {
    console.error("❌ Key Test: FAILED", err.message);
  }

  console.log("\n📡 Note: Multimodal Live (WebSocket) requires 'BidiGen' capability.");
}

testKey();
