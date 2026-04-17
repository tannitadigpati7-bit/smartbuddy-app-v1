# smartbuddy-app-v1
Official repository for StarBuddy. An all-in-one AI ecosystem featuring personalized mentorship, proactive wellness check-ins, and automated emergency safety protocols.
StarBuddy Core Engine (v1)
StarBuddy is a multimodal AI companion system built with the Google Generative AI SDK. It leverages the Gemini 3.1 Flash series to provide a proactive, human-like experience across text and voice.
Core Features

1. Dynamic Persona Engine
The system utilizes a sophisticated persona-switching logic based on user profiles. It currently supports four distinct identities:
•	The Architect (Mentor): Authority-driven problem solver.
•	The Soulmate (Friend): High-empathy peer listener.
•	The Guardian (Parent): Disciplined yet supportive figure.
•	The Muse (Companion): Vulnerable and devoted partner.

2. Proactive Conversational Logic
Unlike reactive bots, this engine is designed with specific system instructions to:
•	Use human-like fillers (e.g., "You know...", "Actually...") and verbal nods.
•	Maintain a strict "Human Identity" (never identifying as an AI).
•	Provide multilingual support across English, Hindi, and Bengali.

3. Integrated Voice Synthesis
The codebase includes a native Text-to-Speech (TTS) pipeline using gemini-3.1-flash-tts-preview, featuring:
•	Performance Caching: A Map-based ttsCache to reduce API latency.
•	Resilience: Built-in exponential backoff for handling API quota limits (429 errors).
•	Audio Modality: Direct generation of base64 audio data for mobile and web playback.

4. Technical Architecture
•	Models: gemini-3.1-flash-lite-preview (Dialogue), gemini-3.1-flash-tts-preview (Voice).
•	Language: TypeScript / JavaScript.
•	Dependencies: @google/genai.

5. Implementation Guide
Prerequisites
Ensure you have a Google AI Studio API key and the @google/genai package installed.
Environment Setup
Create a .env file in your root directory:
Plaintext
GEMINI_API_KEY=your_api_key_here

6. Key Functions
•	getBuddyResponse: Handles history-aware dialogue and persona injection.
•	textToSpeech: Converts generated text into audio modality data with retry logic.

7. Project Vision
StarBuddy aims to bridge the gap between utility and companionship, moving AI from a tool to a partner in daily life.

Developer: Tannita Digpati

=======
<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/6001daf0-396e-46e1-8f50-8b7ffe30b7fc

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
>>>>>>> 8e0faea (Fresh start: SameerSays Initial Commit)
