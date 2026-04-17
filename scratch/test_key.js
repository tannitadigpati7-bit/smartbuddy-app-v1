import { GoogleGenerativeAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

async function testKey() {
  const apiKey = process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    console.error("❌ No VITE_GEMINI_API_KEY found in .env.local");
    return;
  }

  console.log(`🔍 Testing Key: ${apiKey.substring(0, 10)}...`);
  
  const genAI = new GoogleGenerativeAI(apiKey);
  
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });
    const result = await model.generateContent("Hello, respond in one word.");
    console.log("✅ Text Generation: SUCCESS");
    console.log("Response:", result.response.text());
  } catch (err) {
    console.error("❌ Text Generation: FAILED", err.message);
  }

  console.log("\n📡 Note: Multimodal Live (WebSocket) requires 'BidiGen' capability.");
  console.log("If 1008 occurs, your key lacks Real-time permissions.");
}

testKey();
