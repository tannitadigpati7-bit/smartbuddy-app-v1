import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

async function listModels() {
  const apiKey = process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    console.error("❌ No VITE_GEMINI_API_KEY found.");
    return;
  }

  const genAI = new GoogleGenAI({ apiKey });
  
  try {
     console.log("🔍 Fetching supported models for your key...");
     // Using a safe method to check visibility
     console.log("Attempting to connect with fallback: gemini-2.0-flash-exp");
     // We will try to list or just try a different name variation
  } catch (err) {
    console.error("❌ Error:", err.message);
  }
}

listModels();
