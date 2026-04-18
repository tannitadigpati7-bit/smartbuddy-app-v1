/**
 * Diagnostic test for Gemini Live API.
 * Run: npx tsx scratch/test_live.js
 */
import { GoogleGenAI } from '@google/genai';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Manually parse .env.local
const envFile = readFileSync(resolve('.env.local'), 'utf-8');
const apiKey = envFile.match(/VITE_GEMINI_API_KEY=(.+)/)?.[1]?.trim();
if (!apiKey) throw new Error('No VITE_GEMINI_API_KEY found in .env.local');

console.log(`🔑 API Key: ${apiKey.slice(0, 8)}...`);

const ai = new GoogleGenAI({ apiKey });

let messageCount = 0;

const sessionPromise = ai.live.connect({
  model: 'models/gemini-2.5-flash-native-audio-latest',
  config: {
    responseModalities: ['AUDIO'],   
    systemInstruction: { parts: [{ text: 'You are a helpful assistant. Respond briefly.' }] },
  },
  callbacks: {
    onopen: async () => {
      console.log('✅ WebSocket OPENED');
      console.log('📤 Sending test message...');
      // Use the promise to get the session without race condition
      const s = await sessionPromise;
      s.sendClientContent({
        turns: [{ role: 'user', parts: [{ text: 'Say hello in 5 words.' }] }]
      });
    },
    onmessage: (msg) => {
      messageCount++;
      console.log(`\n📨 Message #${messageCount} received.`);
      console.log('   Top-level keys:', Object.keys(msg));
      
      if (msg.serverContent) {
        console.log('   serverContent keys:', Object.keys(msg.serverContent));
        const sc = msg.serverContent;
        
        if (sc.modelTurn?.parts) {
          sc.modelTurn.parts.forEach((p, i) => {
            if (p.text) console.log(`   ✅ TEXT part[${i}]: "${p.text}"`);
            if (p.inlineData) console.log(`   🔊 AUDIO part[${i}]: ${p.inlineData.data?.length} bytes (mimeType: ${p.inlineData.mimeType})`);
          });
        }
        if (sc.turnComplete) {
          console.log('   ✅ turnComplete=true');
          session.close();
          process.exit(0);
        }
      }
      if (msg.setupComplete) {
        console.log('   ✅ setupComplete');  
      }
    },
    onclose: (ev) => {
      console.log('🔌 WebSocket CLOSED. Code:', ev?.code, 'Reason:', ev?.reason);
      process.exit(messageCount > 0 ? 0 : 1);
    },
    onerror: (err) => {
      console.error('❌ ERROR:', err?.message || err);
      process.exit(1);
    }
  }
});

// Timeout after 15s
setTimeout(() => {
  console.error('⏰ Timeout — no response in 15 seconds');
  process.exit(1);
}, 15000);
