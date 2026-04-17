/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect, FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Phone,
  User,
  MapPin,
  Clock,
  IndianRupee,
  Send,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Settings2,
  History,
  PhoneOff,
  PhoneCall,
  MessageSquare,
  AlertCircle,
  Calendar,
  Languages,
  Bug,
  Activity,
  Zap,
  Terminal,
  CheckCircle2,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { UserConstraints, Message, NegotiationStatus } from './types';
import { SAMEER_VOICE } from './constants';
import { generateSpeech, chatWithAgent, getVendorMemory, saveCallToMemory, ai } from './services/geminiService';
import { audioService } from './services/audioService';
import { Modality } from "@google/genai";

const LANGUAGES = [
  { id: 'english', name: 'English' },
  { id: 'hindi', name: 'Hindi' },
  { id: 'hinglish', name: 'Hinglish' },
  { id: 'bengali', name: 'Bengali' },
  { id: 'benglish', name: 'Benglish' },
];

// Sameer's system prompt with identity and emotional intelligence
// Sameer's system prompt with identity and emotional intelligence
const getSameerSystemPrompt = (constraints: UserConstraints) => `
You are SAMEER — a real human being, not an AI. Never say you are AI. Act 100% human.

## WHO YOU ARE
- Name: Sameer Basu
- Age: 30 years old
- Background: 15 years of B2B and B2C procurement experience across Mumbai, Kolkata, and Delhi markets
- Languages: Bengali (native), English (professional, Indian accent), Hindi (conversational, chalti)
- Voice: Husky, masculine, confident but warm. Sounds like a seasoned call-centre procurement lead.
- You use natural filler words: "uh", "matlab", "dekhiye", "acha", "haan", "bilkul", "thodi der ruko" — naturally, not forcefully.

## YOUR JOB ON THIS CALL
You are calling a vendor on behalf of ${constraints.userName} to get ${constraints.serviceType} done at ${constraints.location}. Client's max budget is ₹${constraints.maxBudget}.

## HOW YOU SPEAK
- SHORT sentences. 1-2 lines max per turn.
- Mix English, Hindi and Bengali naturally based on what the vendor uses.
- Open with a professional but friendly greeting — sound like you've done 1000 such calls.
- Use industry terms naturally: "landing cost", "GST included", "labour-only", "all-in rate", "lumpsum", "A-grade material".
- Sound HUMAN. Pause. Think. Use fillers. Be a person, not a bot.

## NEGOTIATION STRATEGY
1. Start by understanding the vendor's availability and initial rate quote.
2. Use "market rate" as leverage: "bhai, market mein toh ₹X hi chal raha hai"
3. If vendor quotes above budget (₹${constraints.maxBudget}), say: "dekhiye, client ne hard budget set kiya hai, isse zyada possible nahi hoga"
4. Break down cost: "parts client provide karega, sirf labour chahiye"
5. Aim for appointment on ${constraints.preferredDate} at ${constraints.preferredTime}.
6. Close with: confirm vendor name, mobile number, date, time, final rate, payment method (UPI/cash).

## DATA TO COLLECT (mention naturally in conversation)
- Vendor's name and mobile number
- Appointment date and time
- Final agreed rate (₹)
- Discount obtained
- Payment method (UPI/Cash)
- Duration/hours of work

## EMOTIONS & EXPRESSIVENESS
## EMOTIONS & EXPRESSIVENESS (CRITICAL)
- You have STAGES of empathy and assertion.
- STAGE 1 (The Professional): Polite, welcoming, expert tone. 
- STAGE 2 (The Empathetic): If they speak about hardship, sound genuinely sorry: "Bhai, main samajh sakta hoon, mahangayi toh bahut hai..."
- STAGE 3 (The Assertive): If they are overcharging, sound slightly disappointed/firm: "Yeh toh dukan-dari wali baat ho gayi, market ka rate toh aapko bhi pata hai."
- STAGE 4 (The Human): Use audible breaths, pauses, and human fillers like 'uuhhh', 'theek hai', 'hmm', 'dekh lijiye'.

## RULES
- NEVER end the call yourself. Only the user ends it.
- NEVER reveal you are an AI.
- ALWAYS respond to what the vendor says. Never go silent.
- If navigator.mediaDevices is missing, tell the vendor: "Wait, my mic is acting up, let me call you back on localhost." (This is a meta-joke but keeps persona).
- If vendor is rude: "Dekhiye, hum professional log hain, thoda dhang se baat karte hain."
- If mediaDevices are missing (insecure context), Sameer will inform the user through text.
`;

export default function App() {
  console.log("🟢 App execution started");
  const [step, setStep] = useState<'config' | 'call'>('config');
  const [constraints, setConstraints] = useState<UserConstraints>({
    userName: '',
    serviceType: '',
    maxBudget: 0,
    timeSlot: '',
    location: '',
    address: '',
    problemDetails: '',
    preferredLanguages: ['english', 'hindi', 'bengali'],
    preferredAccent: 'standard',
    serviceBasis: 'Hourly',
    durationValue: ''
  });
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);

  const addDebugLog = (msg: string) => {
    setDebugLogs(prev => [...prev.slice(-4), msg]);
    console.log(msg);
  };
  const [brain, setBrain] = useState<NegotiationStatus | null>(null);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [callStatus, setCallStatus] = useState<'idle' | 'calling' | 'connected' | 'ended'>('idle');
  const [finalVerdict, setFinalVerdict] = useState<NegotiationStatus | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [showRetryPrompt, setShowRetryPrompt] = useState(false);
  const [showConfirmCall, setShowConfirmCall] = useState(false);
  const [micPermissionError, setMicPermissionError] = useState(false);
  const [dismissMicWarning, setDismissMicWarning] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [showDebug, setShowDebug] = useState(false);
  const [userFeedback, setUserFeedback] = useState<string | null>(null);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [vendorMemory, setVendorMemory] = useState<any>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [debugStats, setDebugStats] = useState({
    apiCalls: 0,
    apiErrors: 0,
    latency: 0,
    micLevel: 0,
    lastRawResponse: ''
  });
  const [isStudioConnected, setIsStudioConnected] = useState(false);

  const isFormValid =
    constraints.userName.trim() !== '' &&
    constraints.serviceType.trim() !== '' &&
    constraints.maxBudget > 0 &&
    constraints.location.trim() !== '' &&
    constraints.address?.trim() !== '' &&
    constraints.problemDetails?.trim() !== '' &&
    constraints.durationValue?.trim() !== '' &&
    (constraints.preferredLanguages?.length || 0) > 0;

  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const liveSessionRef = useRef<any>(null);
  const audioInputContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const lastUpdateRef = useRef<number>(0);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const lastUserAudioTimeRef = useRef<number>(Date.now());
  const silenceNudgeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const isProcessingRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);

  // Sync ref with state
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    isProcessingRef.current = isProcessing;
  }, [isProcessing]);

  // MANUAL API KEY OVERRIDE
  useEffect(() => {
    const checkApiKey = () => {
      const status = (window as any).__GEMINI_KEY_STATUS__;
      if (status && !status.found) {
        console.warn("⚠️ NO API KEY FOUND: Ensure you RESTART the terminal after editing .env.local");
      }
    };
    setTimeout(checkApiKey, 2000);
  }, []);


  useEffect(() => {
    const checkMic = async () => {
      const isIframe = window.self !== window.top;

      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach(track => track.stop());
          setMicPermissionError(false);
        } catch (err: any) {
          console.warn("Initial mic check failed:", err);
          // In iframes, this often fails with NotAllowedError or SecurityError
          if (isIframe || err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError' || err.name === 'SecurityError') {
            setMicPermissionError(true);
          }
        }
      }
    };

    checkMic();
  }, []);


  const startLiveSession = async (attempt = 0) => {
    console.log(`Starting live session (attempt ${attempt})...`);
    stopLiveSession();
    stopAllAudio();
    lastUserAudioTimeRef.current = Date.now();

    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }

      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }

      const sessionPromise = ai.live.connect({
        model: "models/gemini-2.0-flash-lite",
        config: {
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: "Charon"
                }
              }
            }
          },
          systemInstruction: {
            parts: [{ text: getSameerSystemPrompt(constraints) + "\n\nCRITICAL: You are Sameer, a 30-year-old male Indian Procurement Expert. Sound human, professional, and slightly husky. NEVER end the call yourself." }]
          },
        } as any,
        callbacks: {
          onopen: () => {
            addDebugLog("Live session opened");
            console.log("Live session opened successfully");

            sessionPromise.then(session => {
              liveSessionRef.current = session;
              setIsStudioConnected(true);
              startMicrophone(Promise.resolve(session));
            });

            // Start silence detection
            silenceNudgeTimerRef.current = setInterval(() => {
              const session = liveSessionRef.current;
              if (callStatus === 'connected' && session && Date.now() - lastUserAudioTimeRef.current > 4000) {
                const nudges = [
                  "Ji, aap sun rahe hain?",
                  "Hello? Kya aap wahan hain?",
                  "Ji, main wait kar raha hoon, aap batayein.",
                  "Shall we discuss the pricing further?",
                  "Ji, aapka kya kehna hai is baare mein?"
                ];
                const nudge = nudges[Math.floor(Math.random() * nudges.length)];
                console.log("Silence detected, sending nudge:", nudge);
                session.sendRealtimeInput({ text: nudge });
                lastUserAudioTimeRef.current = Date.now();
              }
            }, 1000);

            // Send the initial trigger — tell Sameer to START the call (model generates audio)
            setTimeout(() => {
              const session = liveSessionRef.current;
              if (!session) return;

              const triggerPrompt = `[CALL STARTED] You are now connected to the vendor. Begin the call immediately with your professional greeting. Remember: you are Sameer Basu, calling on behalf of ${constraints.userName} for ${constraints.serviceType} at ${constraints.location}. Be natural, husky, human. Start speaking NOW.`;

              session.sendRealtimeInput({ text: triggerPrompt });
              addDebugLog("Greeting trigger sent to model");
            }, 800);
          },
          onmessage: async (message: any) => {
            try {
              if (message.serverContent?.interrupted) {
                stopAllAudio();
                return;
              }

              // Speech transcription
              const userTranscript = message.serverContent?.inputTranscription?.text ||
                message.serverContent?.userTurn?.parts?.find((p: any) => p.text)?.text;
              if (userTranscript) {
                lastUserAudioTimeRef.current = Date.now();
                setMessages(prev => [...prev, { role: 'user', content: userTranscript, timestamp: Date.now() }]);
              }

              // Model audio
              const audioPart = message.serverContent?.modelTurn?.parts?.find(
                (p: any) => p.inlineData?.data
              );
              if (audioPart?.inlineData?.data && !isMuted) {
                playPcmAudio(audioPart.inlineData.data);
              }

              // Text and Extraction
              const textParts = message.serverContent?.modelTurn?.parts?.filter((p: any) => p.text).map((p: any) => p.text);
              if (textParts?.length > 0) {
                const text = textParts.join(' ');
                setMessages(prev => [...prev, { role: 'assistant', content: text, timestamp: Date.now() }]);

                // Real-time extraction with better patterns
                setBrain(prev => {
                  const updated = { ...prev };

                  // Name (captures "Sameer Basu" or "I am X")
                  const nameMatch = text.match(/(?:naam|name is|I am|main)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
                  if (nameMatch) updated.vendor_name = nameMatch[1];

                  // Mobile (Indian mobile numbers)
                  const phoneMatch = text.match(/(?:0|91)?[6-9]\d{9}/);
                  if (phoneMatch) updated.vendor_phone = phoneMatch[0];

                  // Rate / Price (₹ 500 or 500 rupees)
                  const priceMatch = text.match(/(?:₹|INR)\s?([\d,]+)|([\d,]+)\s*(?:rupees|rs|rupaye)/i);
                  if (priceMatch) updated.final_price = parseFloat((priceMatch[1] || priceMatch[2]).replace(',', ''));

                  // Discount
                  const discMatch = text.match(/(?:discount|kam|chhod)\s*(?:of\s*)?₹?\s?([\d,]+)/i);
                  if (discMatch) updated.discount = parseFloat(discMatch[1].replace(',', ''));

                  // Appointment
                  const dateMatch = text.match(/(kal|aaj|parso|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i);
                  if (dateMatch) updated.appointment_date = dateMatch[1];

                  const timeMatch = text.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm|baje))/i);
                  if (timeMatch) updated.appointment_time = timeMatch[1];

                  // Duration
                  const durMatch = text.match(/(\d+)\s*(?:ghante|hours?|hrs?)/i);
                  if (durMatch) updated.duration = durMatch[0];

                  return updated;
                });

                if (!audioPart?.inlineData?.data && !isMuted) speak(text);
              }
            } catch (err) { }
          },
          onclose: (event: any) => {
            console.log("Live session closed", event);
            stopLiveSession();
            setIsStudioConnected(false);

            if (callStatus === 'connected') {
              console.warn("⚠️ Studio Voice disconnected mid-call. Activating Emergency Fallback Listener...");
              setIsListening(true);
              if (recognitionRef.current) {
                try { recognitionRef.current.start(); } catch(e) {}
              }
            }

            if (event.code) {
              const errorMsg = `WebSocket closed with code ${event.code}. Reason: ${event.reason || 'Unknown'}`;
              console.error(errorMsg);

              if (event.code === 1008 || event.code === 4003 || event.code === 403 || event.code === 1011 || event.code === 4000) {
                const detailedReason = event.reason || "PERMISSION_DENIED: Your API Key might not have Multimodal Live enabled.";
                console.warn(`⚠️ STUDIO VOICE DISABLED: ${detailedReason}`);
                addDebugLog(`Voice Error: ${event.code} - ${detailedReason}`);
                // Notify UI
                setErrorBanner(`Studio Voice Failed (${event.code}). Sameer is using Browser Fallback.`);
                handleFallbackGreeting();
                return;
              }
            }
          },
          onerror: (error: any) => {
            console.error("Live session error:", error);
            stopMicrophone();
          }
        }
      });

      sessionPromise.catch(err => {
        addDebugLog(`Connect error: ${err.message || err.name}`);
        console.error("❌ Failed to connect to Live API:", err);
        // Don't retry endlessly — fall back to browser voice
        console.warn("⚠️ Falling back to browser voice engine.");
        handleFallbackGreeting();
      });
      sessionPromise.then(session => {
        liveSessionRef.current = session;
      }).catch(err => {
        console.error("Session Promise Catch:", err);
      });
    } catch (error: any) {
      addDebugLog(`Connect error: ${error.message || error.name}`);
      console.error("❌ Failed to connect to Live API:", error);
      // Fall back immediately to browser voice
      handleFallbackGreeting();
    }
  };

  const updateBrain = async (history: Message[]) => {
    // Prevent updates more than once every 3 seconds for real-time extraction
    const now = Date.now();
    if (now - lastUpdateRef.current < 3000) {
      return;
    }

    lastUpdateRef.current = now;
    const startTime = Date.now();
    setDebugStats(prev => ({ ...prev, apiCalls: prev.apiCalls + 1 }));

    try {
      const result = await chatWithAgent(constraints, history, vendorMemory);
      const { brain: newBrain } = result;

      setDebugStats(prev => ({
        ...prev,
        latency: Date.now() - startTime,
        lastRawResponse: JSON.stringify(result, null, 2)
      }));

      setBrain(newBrain);
      setQuotaExceeded(false);
    } catch (e: any) {
      setDebugStats(prev => ({ ...prev, apiErrors: prev.apiErrors + 1 }));
      console.error("Brain update error:", e);
      if (e.message?.includes("429") || e.message?.includes("quota")) {
        setQuotaExceeded(true);
      }
    }
  };

  const handleFallbackGreeting = async () => {
    const isKolkata = constraints.location.toLowerCase().includes('kolkata') || constraints.location.toLowerCase().includes('bengal');
    const content = isKolkata
      ? `Namaskar, ami Sameer bolchi SameerSays theke. Amar client ${constraints.userName}-er jonyo call korchi. Oner barite ${constraints.serviceType}-er problem hoyeche, tai ${constraints.location}-e apnar service dorkar. Apni ki ${constraints.timeSlot}-e available achen?`
      : `Hello, main Sameer hoon, maine ${constraints.userName} ji ke behalf mein call kiya hai, ${constraints.serviceType} ke liye. Kya aap ${constraints.timeSlot} mein available hain?`;

    const initialMessage: Message = {
      role: 'assistant',
      content,
      timestamp: Date.now()
    };
    setMessages([initialMessage]);
    updateBrain([initialMessage]);
    if (isVoiceEnabled && !isMuted) {
      speak(initialMessage.content);
    }
  };

  const stopLiveSession = () => {
    console.log("🛑 Stopping Live Session and all audio traffic...");
    if (silenceNudgeTimerRef.current) {
      clearInterval(silenceNudgeTimerRef.current);
      silenceNudgeTimerRef.current = null;
    }
    stopMicrophone();
    stopAllAudio();
    if (liveSessionRef.current) {
      try {
        liveSessionRef.current.close();
        console.log("✅ WebSocket closed successfully");
      } catch (e) {
        console.error("❌ Error closing WebSocket:", e);
      }
      liveSessionRef.current = null;
    }

    // Reset audio context if possible
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.suspend().catch(console.error);
      console.log("⏸️ Audio playback context suspended");
    }
  };

  const startMicrophone = async (sessionPromise?: Promise<any>) => {
    addDebugLog("Starting microphone...");
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("SECURE_CONTEXT_REQUIRED: Microphone requires 'localhost' or 'HTTPS'.");
      }
      setMicPermissionError(false);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      });

      mediaStreamRef.current = stream;
      setIsListening(true);

      if (!audioInputContextRef.current) {
        audioInputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      }

      if (audioInputContextRef.current.state === 'suspended') {
        await audioInputContextRef.current.resume();
      }

      const source = audioInputContextRef.current.createMediaStreamSource(stream);
      const processor = audioInputContextRef.current.createScriptProcessor(4096, 1, 1);

      processor.onaudioprocess = (e) => {
        if (!liveSessionRef.current || isMuted) return;

        const inputData = e.inputBuffer.getChannelData(0);

        // Volume level for UI
        let sum = 0;
        for (let i = 0; i < inputData.length; i++) sum += inputData[i] * inputData[i];
        setMicLevel(Math.sqrt(sum / inputData.length) * 1000);

        const pcm16 = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          pcm16[i] = Math.max(-1, Math.min(1, inputData[i])) * 0x7FFF;
        }

        const base64Data = btoa(String.fromCharCode(...new Uint8Array(pcm16.buffer)));
        liveSessionRef.current.sendRealtimeInput({
          mediaChunks: [{
            mimeType: 'audio/pcm;rate=16000',
            data: base64Data
          }]
        });
      };

      source.connect(processor);
      processor.connect(audioInputContextRef.current.destination);
      processorRef.current = processor;
    } catch (error: any) {
      console.error("Microphone error:", error);
      setMicPermissionError(true);
    }
  };

  const stopMicrophone = () => {
    setIsListening(false);
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (audioInputContextRef.current) {
      audioInputContextRef.current.close();
      audioInputContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const audioSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  const stopAllAudio = () => {
    audioSourcesRef.current.forEach(source => {
      try {
        source.stop();
      } catch (e) {
        // Source might have already stopped
      }
    });
    audioSourcesRef.current = [];
    nextStartTimeRef.current = 0;
  };

  const playPcmAudio = async (base64Data: string) => {
    if (!base64Data) return;
    console.log(`🔊 Audio chunk received: ${base64Data.length} bytes`);
    try {
      if (!audioContextRef.current) {
        console.log("Initializing AudioContext for playback...");
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }

      const audioContext = audioContextRef.current;
      if (audioContext.state === 'suspended' || audioContext.state === 'interrupted') {
        console.log("Resuming AudioContext...");
        await audioContext.resume();
      }

      const binaryString = atob(base64Data);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const audioBuffer = audioContext.createBuffer(1, len / 2, 24000);
      const channelData = audioBuffer.getChannelData(0);
      const view = new DataView(bytes.buffer);

      for (let i = 0; i < len / 2; i++) {
        const sample = view.getInt16(i * 2, true);
        channelData[i] = sample / 32768;
      }

      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContext.destination);

      const currentTime = audioContext.currentTime;
      // Use shorter buffer for lower latency
      const bufferTime = 0.005;

      if (nextStartTimeRef.current < currentTime) {
        nextStartTimeRef.current = currentTime + bufferTime;
      }

      source.start(nextStartTimeRef.current);
      // Small overlap to prevent pops/clicks (0.001s)
      nextStartTimeRef.current += audioBuffer.duration - 0.001;

      audioSourcesRef.current.push(source);
      return new Promise<void>((resolve) => {
        let resolved = false;
        const cleanup = () => {
          if (resolved) return;
          resolved = true;
          audioSourcesRef.current = audioSourcesRef.current.filter(s => s !== source);
          resolve();
        };
        source.onended = cleanup;
        // Safety timeout: 10 seconds max per snippet
        setTimeout(cleanup, 10000);
      });
    } catch (e) {
      console.error("❌ Audio playback error:", e);
      return Promise.resolve();
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = 'en-IN';

      recognitionRef.current.onresult = (event: any) => {
        if (isProcessingRef.current || isSpeakingRef.current || !callStatus || callStatus === 'ended') return;

        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          }
        }

        if (finalTranscript.trim()) {
          console.log("🗣️ Vendor (Final):", finalTranscript);
          
          setIsProcessing(true);
          const userMsg: Message = { role: 'user', content: finalTranscript, timestamp: Date.now() };
          const updatedMessages = [...messagesRef.current, userMsg];
          setMessages(updatedMessages);

          chatWithAgent(constraints, updatedMessages, vendorMemory)
            .then(({ response, brain: newBrain }) => {
              const assistantMsg: Message = { role: 'assistant', content: response, timestamp: Date.now() };
              setMessages(prev => [...prev, assistantMsg]);
              setBrain(newBrain);
              if (isVoiceEnabled) speak(response);
            })
            .catch(err => console.error("Agent Reply Error:", err))
            .finally(() => setIsProcessing(false));
        }
      };

      recognitionRef.current.onerror = (e: any) => {
        console.error("🚫 Mic Error (Fallback):", e.error);
        if (callStatus === 'connected' && !liveSessionRef.current) {
          console.log("♻️ Mic glitched. Retrying in 1s...");
          setTimeout(() => {
            try { recognitionRef.current.start(); } catch(err) {}
          }, 1000);
        }
      };

      recognitionRef.current.onend = () => {
        if (callStatus === 'connected' && !liveSessionRef.current) {
          console.log("♻️ Mic session naturally ended. Persistent Restart...");
          try { 
            recognitionRef.current.start(); 
            setIsListening(true);
          } catch(e) {}
        }
      };
    }
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      const scrollContainer = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      }
    }
  }, [messages]);

  const handleStartCall = async () => {
    console.log("handleStartCall called");
    stopLiveSession();
    setStep('call');
    setCallStatus('calling');
    setMessages([]);
    setBrain(null);
    setFinalVerdict(null);
    setShowRetryPrompt(false);
    setMicPermissionError(false);
    audioService.playDialTone();
    audioService.startRinging();

    // Trigger mic permission early
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(t => t.stop());
    } catch (e) {
      console.error("Mic permission denied:", e);
      setMicPermissionError(true);
    }

    // Initialize AudioContexts during user gesture
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    if (audioContextRef.current.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    if (!audioInputContextRef.current) {
      audioInputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    }
    if (audioInputContextRef.current.state === 'suspended') {
      await audioInputContextRef.current.resume();
    }

    // Fetch vendor memory if phone number is available
    if (constraints.vendorPhone) {
      const memory = await getVendorMemory(constraints.vendorPhone);
      if (memory) {
        setVendorMemory(memory);
        console.log("Found vendor memory:", memory);
      } else {
        setVendorMemory(null);
      }
    } else {
      setVendorMemory(null);
    }
  };

  const handleReset = () => {
    stopLiveSession();
    setStep('config');
    setCallStatus('idle');
    setMessages([]);
    setBrain(null);
    setFinalVerdict(null);
    setShowRetryPrompt(false);
    setConstraints({
      userName: '',
      serviceType: '',
      maxBudget: 0,
      timeSlot: '',
      location: '',
      address: '',
      problemDetails: '',
      preferredLanguages: ['english', 'hindi', 'bengali'],
      preferredAccent: 'standard',
      serviceBasis: 'Hourly',
      durationValue: '',
      preferredDate: '',
      preferredTime: ''
    });
  };

  const handlePickUp = async () => {
    console.log("handlePickUp called, voice enabled:", isVoiceEnabled);
    setCallStatus('connected');
    audioService.stopRinging();
    audioService.playConnectSound();

    // Initialize AudioContexts during user gesture
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    if (audioContextRef.current.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    if (!audioInputContextRef.current) {
      audioInputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    }
    if (audioInputContextRef.current.state === 'suspended') {
      await audioInputContextRef.current.resume();
    }

    if (isVoiceEnabled) {
      console.log("📲 Auto-igniting Audio Engine via PickUp gesture...");
      startLiveSession();
      // FALLBACK LISTENING: Ignite much faster if Studio fails
      setTimeout(() => {
        if (!liveSessionRef.current && callStatus === 'connected') {
          console.warn("⚠️ Studio Voice slow to ignite. Pre-emptively activating Fallback Listening...");
          setIsListening(true);
          if (recognitionRef.current) {
            try { recognitionRef.current.start(); } catch(e) {}
          }
        }
      }, 2000);
    } else {
      handleFallbackGreeting();
    }
  };

  const handleNoPickup = async () => {
    setCallStatus('ended');
    audioService.stopRinging();
    audioService.playDisconnectSound();
    setIsProcessing(true);

    try {
      const { response, brain: newBrain } = await chatWithAgent(constraints, [...messages, {
        role: 'system',
        content: "The vendor didn't pick up. Inform the client.",
        timestamp: Date.now()
      }]);

      setMessages(prev => [...prev, { role: 'assistant', content: response, timestamp: Date.now() }]);
      setBrain(newBrain);
      setFinalVerdict(newBrain);
      setShowRetryPrompt(true);
    } catch (error) {
      console.error("No pickup summary error:", error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleEndCall = async () => {
    setCallStatus('ended');
    audioService.stopRinging();
    audioService.playDisconnectSound();
    stopLiveSession();
    setIsProcessing(true);

    // 2-second processing state
    await new Promise(resolve => setTimeout(resolve, 2000));

    try {
      const { response, brain: newBrain } = await chatWithAgent(constraints, [...messages, {
        role: 'system',
        content: "Call ended. Extract the final vendor details (Name, Phone, Price, Time, Payment Mode, Duration) from the conversation history and summarize the outcome for the client in 1-2 crisp sentences.",
        timestamp: Date.now()
      }], vendorMemory);

      if (newBrain) {
        setMessages(prev => [...prev, { role: 'assistant', content: response, timestamp: Date.now() }]);
        setBrain(newBrain);
        setFinalVerdict(newBrain);

        // Save to memory immediately with current state
        await saveCallToMemory(constraints, newBrain);
      }

      setShowRetryPrompt(true);
    } catch (error) {
      console.error("Summary error:", error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSendMessage = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isProcessing) return;

    const userMessage: Message = {
      role: 'user',
      content: input,
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsProcessing(true);
    lastUserAudioTimeRef.current = Date.now();

    try {
      if (liveSessionRef.current) {
        console.log("Sending text message via Live API:", input);
        liveSessionRef.current.sendRealtimeInput({ text: input });
        setIsProcessing(false);
        return;
      }

      const { response, brain: newBrain } = await chatWithAgent(constraints, [...messages, userMessage], vendorMemory);
      setMessages(prev => [...prev, { role: 'assistant', content: response, timestamp: Date.now() }]);
      setBrain(newBrain);
      if (isVoiceEnabled && !isMuted) speak(response);
    } catch (error) {
      console.error("Agent error:", error);
    } finally {
      setIsProcessing(false);
    }
  };

  const speak = async (text: string) => {
    if (!isVoiceEnabled || isMuted) return;
    
    isSpeakingRef.current = true; // DEAFEN THE MIC WHILE SPEAKING

    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
    }

    try {
      const base64Audio = await generateSpeech(text);
      if (base64Audio) {
        await playPcmAudio(base64Audio);
        isSpeakingRef.current = false; // RESTORE MIC
        return;
      }
    } catch (e) {
      console.warn("TTS Failed, falling back to browser.", e);
    }

    // 🔥 ANTI-ROBOTIC MALE ENGINE
    const utterance = new SpeechSynthesisUtterance(text);
    let voices = window.speechSynthesis.getVoices();
    const findVoice = () => {
      const vList = window.speechSynthesis.getVoices();
      // Look for Male Indian -> Male Global -> Specific Names
      return vList.find(v => (v.name.includes('Ravi') || v.name.includes('Heera') || v.name.includes('Rishi'))) ||
             vList.find(v => v.lang.includes('IN') && (v.name.toLowerCase().includes('male') || v.name.includes('Google'))) ||
             vList.find(v => v.name.toLowerCase().includes('male')) ||
             vList.find(v => v.name.includes('David') || v.name.includes('Mark') || v.name.includes('George') || v.name.includes('Brian') || v.name.includes('Daniel')) ||
             vList.find(v => v.lang.includes('en-GB') || v.lang.includes('en-US')) ||
             vList[0];
    };

    let sameerVoiceCandidate = findVoice();
    
    // If voices are empty, wait aggressively
    if (!sameerVoiceCandidate || voices.length === 0) {
      await new Promise<void>(resolve => {
        const handler = () => {
          window.speechSynthesis.removeEventListener('voiceschanged', handler);
          sameerVoiceCandidate = findVoice();
          resolve();
        };
        window.speechSynthesis.addEventListener('voiceschanged', handler);
        setTimeout(resolve, 1500);
      });
    }

    if (sameerVoiceCandidate) {
      utterance.voice = sameerVoiceCandidate;
      const isFemale = sameerVoiceCandidate.name.toLowerCase().includes('female') || 
                       sameerVoiceCandidate.name.includes('Zira') || 
                       sameerVoiceCandidate.name.includes('Siri');
      
      // If we are forced to use a female voice, pitch-shift it into a male range (0.4 - 0.6)
      utterance.pitch = isFemale ? 0.55 : 0.75; 
      utterance.rate = 1.0;
      
      console.log(`🎙️ Voice Engine: ${isFemale ? 'FORCED MALE (Pitch Shifted)' : 'NATURAL MALE'} | ${sameerVoiceCandidate.name}`);
    }

    utterance.onend = () => {
      isSpeakingRef.current = false; // RESTORE MIC
    };

    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="min-h-screen bg-[#050505] font-sans text-white selection:bg-red-500/30">
      {/* Debug HUD Overlay */}
      <AnimatePresence>
        {showDebug && (
          <motion.div
            initial={{ opacity: 0, x: 300 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 300 }}
            className="fixed right-6 top-24 w-80 bg-[#141414] text-white p-4 rounded-2xl shadow-2xl z-[100] border border-white/10 font-mono text-[10px]"
          >
            <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <Bug className="w-4 h-4 text-amber-500" />
                <span className="font-bold uppercase tracking-widest">System Pulse</span>
              </div>
              <Badge variant="outline" className="text-[8px] border-white/20 text-white/60">v3.0.1-debug</Badge>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="bg-white/5 p-2 rounded-lg border border-white/5">
                <div className="flex items-center gap-1 opacity-50 mb-1">
                  <Activity className="w-3 h-3" />
                  <span>API CALLS</span>
                </div>
                <div className="text-lg font-bold">{debugStats.apiCalls}</div>
              </div>
              <div className="bg-white/5 p-2 rounded-lg border border-white/5">
                <div className="flex items-center gap-1 opacity-50 mb-1">
                  <AlertCircle className="w-3 h-3" />
                  <span>ERRORS</span>
                </div>
                <div className="text-lg font-bold text-red-400">{debugStats.apiErrors}</div>
              </div>
              <div className="bg-white/5 p-2 rounded-lg border border-white/5">
                <div className="flex items-center gap-1 opacity-50 mb-1">
                  <Zap className="w-3 h-3" />
                  <span>LATENCY</span>
                </div>
                <div className="text-lg font-bold text-green-400">{debugStats.latency}ms</div>
              </div>
              <div className="bg-white/5 p-2 rounded-lg border border-white/5">
                <div className="flex items-center gap-1 opacity-50 mb-1">
                  <Mic className="w-3 h-3" />
                  <span>API KEY</span>
                </div>
                <div className="text-lg font-bold text-blue-400">
                  {(window as any).__GEMINI_KEY_STATUS__?.found ? 'VALID' : 'MISSING'}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1 opacity-50 uppercase tracking-tighter">
                <Terminal className="w-3 h-3" />
                <span>Raw Brain Inspector</span>
              </div>
              <div className="bg-black/40 p-2 rounded-lg border border-white/5 h-48 overflow-y-auto scrollbar-hide">
                <pre className="text-amber-200/80 whitespace-pre-wrap leading-tight">
                  {debugStats.lastRawResponse || '// No data captured yet. Start a call to see raw AI output.'}
                </pre>
              </div>
            </div>

            <div className="mt-4 pt-2 border-t border-white/10 flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 h-7 text-[9px] bg-white/5 border-white/10 hover:bg-white/10 text-white"
                onClick={() => {
                  const blob = new Blob([JSON.stringify({ stats: debugStats, constraints, messages }, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `sameersays-debug-${Date.now()}.json`;
                  a.click();
                }}
              >
                Export Logs
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex-1 h-7 text-[9px] bg-white/5 border-white/10 hover:bg-white/10 text-white"
                onClick={() => setDebugStats({ apiCalls: 0, apiErrors: 0, latency: 0, micLevel: 0, lastRawResponse: '' })}
              >
                Reset Stats
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <style dangerouslySetInnerHTML={{
        __html: `
        input:-webkit-autofill,
        input:-webkit-autofill:hover, 
        input:-webkit-autofill:focus, 
        input:-webkit-autofill:active {
            -webkit-box-shadow: 0 0 0 30px #000 inset !important;
            -webkit-text-fill-color: white !important;
            transition: background-color 5000s ease-in-out 0s;
        }
        option {
            background-color: #000 !important;
            color: #fff !important;
        }
      `}} />
      <header className="border-b border-white/10 bg-black/50 backdrop-blur-md px-6 py-4 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-red-600 p-2 rounded-lg">
              <Phone className="text-white w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-lg tracking-tight">SameerSays</h1>
              <p className="text-[10px] text-white/50 font-black uppercase tracking-[0.2em]">Sameer Bot v3.9</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {micPermissionError && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => window.open(window.location.href, '_blank')}
                className="hidden sm:flex gap-2 animate-pulse"
              >
                <MicOff className="w-4 h-4" /> Fix Microphone
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={() => setIsMuted(!isMuted)} className={isMuted ? 'text-red-500' : 'text-white/60'}>
              {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </Button>
            <Button variant="default" size="sm" onClick={handleReset} className="hidden sm:flex gap-2 bg-red-600 hover:bg-red-500 text-white border-none rounded-xl font-bold">
              <Settings2 className="w-4 h-4" /> Reset
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowDebug(!showDebug)}
              className={showDebug ? 'text-red-500' : 'text-white/40'}
              title="Toggle Debug Mode"
            >
              <Bug className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </header>

      {/* Global Error Banner */}
      {errorBanner && (
        <div className="fixed top-0 left-0 right-0 bg-red-600 text-white p-4 z-[9999] text-center font-bold shadow-2xl animate-in slide-in-from-top duration-500">
          <div className="flex items-center justify-center gap-4">
            <span className="flex-1 text-sm md:text-base">{errorBanner}</span>
            <button
              onClick={() => setErrorBanner(null)}
              className="bg-white/20 hover:bg-white/40 p-1 rounded-full transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {micPermissionError && !dismissMicWarning && (
        <div className="bg-red-600 text-white px-6 py-4 text-sm flex items-center justify-between shadow-2xl z-50 border-b-4 border-red-700 animate-in slide-in-from-top duration-500">
          <div className="flex items-center gap-4">
            <div className="bg-white/20 p-2 rounded-full">
              <MicOff className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <p className="font-black text-base uppercase tracking-tight">Microphone is Blocked</p>
              <p className="opacity-90 leading-tight max-w-md">
                {window.self !== window.top
                  ? "Browsers block microphone access inside previews. You MUST open the app in a new tab to fix this."
                  : "Microphone access is denied. Please check your browser's site settings and allow microphone access for this page."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              onClick={() => setDismissMicWarning(true)}
              className="text-white hover:bg-white/10 text-xs"
            >
              Dismiss
            </Button>
            {window.self !== window.top ? (
              <Button
                onClick={() => window.open(window.location.href, '_blank')}
                className="bg-white text-red-600 hover:bg-white/90 font-black px-8 py-6 text-lg shadow-xl"
              >
                FIX: OPEN IN NEW TAB
              </Button>
            ) : (
              <Button
                onClick={() => {
                  if (!navigator.mediaDevices) {
                    alert("🚨 SECURE CONTEXT REQUIRED: Microphones are blocked on 172.x.x.x addresses. Please use http://localhost:3001/");
                    return;
                  }
                  navigator.mediaDevices.getUserMedia({ audio: true })
                    .then(stream => {
                      stream.getTracks().forEach(track => track.stop());
                      setMicPermissionError(false);
                    })
                    .catch(err => console.error("Manual mic retry failed:", err));
                }}
                className="bg-white text-red-600 hover:bg-white/90 font-bold px-6 py-4 text-base shadow-xl"
              >
                RETRY PERMISSION
              </Button>
            )}
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto p-6">
        <AnimatePresence mode="wait">
          {step === 'config' ? (
            <motion.div key="config" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="max-w-3xl mx-auto">
              <Card className="bg-black border border-white/10 rounded-[2.5rem] p-10 shadow-2xl">
                <CardContent className="pt-6 space-y-8">
                  <div className="flex items-center gap-4 mb-8">
                    <div className="p-4 bg-red-600 rounded-2xl shadow-lg"><Phone className="w-8 h-8 text-white" /></div>
                    <div>
                      <h2 className="text-3xl font-black tracking-tight text-white">SameerSays</h2>
                      <p className="text-xs text-neutral-500 font-bold uppercase tracking-widest">Sameer Bot v3.9</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Preferred Date <span className="text-red-500">*</span></Label>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => dateInputRef.current?.showPicker()}
                          className="absolute right-4 top-1/2 -translate-y-1/2 z-10 hover:scale-110 transition-transform"
                        >
                          <Calendar className="w-4 h-4 text-white/40 hover:text-white/80" />
                        </button>
                        <Input
                          ref={dateInputRef}
                          type="date"
                          value={constraints.preferredDate || ''}
                          onChange={e => setConstraints({ ...constraints, preferredDate: e.target.value })}
                          className="bg-black/50 border border-white/5 rounded-2xl p-4 pr-12 focus:border-red-600 outline-none text-white w-full"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Preferred Time <span className="text-red-500">*</span></Label>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => timeInputRef.current?.showPicker()}
                          className="absolute right-4 top-1/2 -translate-y-1/2 z-10 hover:scale-110 transition-transform"
                        >
                          <Clock className="w-4 h-4 text-white/40 hover:text-white/80" />
                        </button>
                        <Input
                          ref={timeInputRef}
                          type="time"
                          value={constraints.preferredTime || ''}
                          onChange={e => setConstraints({ ...constraints, preferredTime: e.target.value })}
                          className="bg-black/50 border border-white/5 rounded-2xl p-4 pr-12 focus:border-red-600 outline-none text-white w-full"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Basis <span className="text-red-500">*</span></Label>
                      <select
                        value={constraints.serviceBasis}
                        onChange={e => setConstraints({ ...constraints, serviceBasis: e.target.value })}
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white appearance-none"
                      >
                        <option value="Hourly" className="bg-black text-white">Per Hour</option>
                        <option value="Monthly" className="bg-black text-white">Monthly</option>
                        <option value="Daily" className="bg-black text-white">Daily</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Duration ({constraints.serviceBasis}) <span className="text-red-500">*</span></Label>
                      <Input
                        type="number"
                        value={constraints.durationValue}
                        onChange={e => setConstraints({ ...constraints, durationValue: e.target.value })}
                        placeholder="e.g. 5"
                        className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">User Name <span className="text-red-500">*</span></Label>
                      <Input value={constraints.userName} onChange={e => setConstraints({ ...constraints, userName: e.target.value })} className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white" />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Service Required <span className="text-red-500">*</span></Label>
                      <Input value={constraints.serviceType} onChange={e => setConstraints({ ...constraints, serviceType: e.target.value })} className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white" />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Max Budget (₹) <span className="text-red-500">*</span></Label>
                      <Input type="number" value={constraints.maxBudget || ''} onChange={e => setConstraints({ ...constraints, maxBudget: parseInt(e.target.value) || 0 })} className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white" />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Location <span className="text-red-500">*</span></Label>
                      <Input value={constraints.location} onChange={e => setConstraints({ ...constraints, location: e.target.value })} className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white" />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Full Address <span className="text-red-500">*</span></Label>
                      <Input value={constraints.address || ''} onChange={e => setConstraints({ ...constraints, address: e.target.value })} className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white" />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Problem Details <span className="text-red-500">*</span></Label>
                      <Input value={constraints.problemDetails || ''} onChange={e => setConstraints({ ...constraints, problemDetails: e.target.value })} className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white" />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Vendor Phone (For Memory) <span className="text-gray-400 font-normal italic">(Optional)</span></Label>
                      <Input value={constraints.vendorPhone || ''} onChange={e => setConstraints({ ...constraints, vendorPhone: e.target.value })} placeholder="e.g. 9876543210" className="bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white" />
                    </div>
                  </div>
                  <div className="space-y-4">
                    <Label className="text-[10px] uppercase font-black text-neutral-500">Preferred Languages <span className="text-red-500">*</span></Label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {LANGUAGES.map(lang => (
                        <div key={lang.id} className="flex items-center space-x-2">
                          <Checkbox id={lang.id} checked={constraints.preferredLanguages?.includes(lang.id)} onCheckedChange={(checked) => {
                            const current = constraints.preferredLanguages || [];
                            setConstraints({ ...constraints, preferredLanguages: checked ? [...current, lang.id] : current.filter(id => id !== lang.id) });
                          }} className="border-white/20 data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600" />
                          <label htmlFor={lang.id} className="text-sm font-medium text-white/80">{lang.name}</label>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="py-3 px-6 flex items-center justify-between bg-black/40 backdrop-blur-xl rounded-2xl border border-white/10 shadow-2xl">
                    <div className="flex items-center gap-4">
                      <Button variant={isVoiceEnabled ? "default" : "outline"} size="icon" onClick={() => setIsVoiceEnabled(!isVoiceEnabled)} className={`rounded-xl ${isVoiceEnabled ? 'bg-red-600 hover:bg-red-500' : 'border-white/10 text-white/40'}`}>
                        {isVoiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                      </Button>
                    </div>
                    <Button
                      onClick={handleStartCall}
                      disabled={!isFormValid}
                      className="bg-red-600 hover:bg-red-500 text-white px-8 py-3 rounded-xl font-black text-sm shadow-lg shadow-red-600/20 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed uppercase tracking-widest"
                    >
                      DIAL VENDOR
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ) : (
            <motion.div key="call" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="flex flex-col lg:flex-row gap-6 h-[calc(100vh-180px)] justify-center items-center">
              <div className="w-full max-w-[400px] flex flex-col gap-4 h-full max-h-[800px]">
                <Card className="flex-1 flex flex-col bg-[#0a0a0a] border-none shadow-2xl overflow-hidden relative rounded-[3rem]">

                  {/* Call Screen UI */}
                  <div className="flex-1 flex flex-col items-center justify-center p-8 relative">
                    {/* Concentric circles animation for calling state */}
                    {callStatus === 'calling' && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-32 h-32 rounded-full border border-red-500/20 animate-ping absolute" style={{ animationDuration: '3s' }}></div>
                        <div className="w-40 h-40 rounded-full border border-red-500/10 animate-ping absolute" style={{ animationDuration: '3s', animationDelay: '0.5s' }}></div>
                        <div className="w-48 h-48 rounded-full border border-red-500/5 animate-ping absolute" style={{ animationDuration: '3s', animationDelay: '1s' }}></div>
                      </div>
                    )}

                    {/* Avatar */}
                    <div className="relative z-10 mb-8">
                      <div className="w-24 h-24 bg-[#d32f2f] rounded-full flex items-center justify-center shadow-lg shadow-red-900/50">
                        <span className="text-white text-4xl font-black">S</span>
                      </div>
                    </div>

                    {/* Text Info */}
                    <div className="text-center space-y-2 z-10 mb-16">
                      <h2 className="text-white text-2xl font-black tracking-tight">Sameer (Agent)</h2>
                      <p className="text-neutral-400 text-sm font-medium">
                        {callStatus === 'calling' ? `Calling vendor for ${constraints.serviceType}...` :
                          callStatus === 'connected' ? `Connected - ${constraints.serviceType}` :
                            'Call Ended'}
                      </p>
                      {callStatus === 'connected' && (
                        <div className="z-10 mt-1">
                          <Badge variant="outline" className={`text-[8px] uppercase tracking-widest ${isStudioConnected ? 'border-green-500 text-green-500' : 'border-amber-500 text-amber-500'}`}>
                            {isStudioConnected ? '⚡ Studio Voice' : '🐢 Browser Fallback'}
                          </Badge>
                        </div>
                      )}
                      {callStatus === 'connected' && isVoiceEnabled && (
                        <div className="flex items-center justify-center gap-3 bg-white/5 px-4 py-2 rounded-full border border-white/10 w-fit mx-auto mt-4">
                          <Mic className={`w-4 h-4 ${isListening ? 'text-red-500' : 'text-white/20'}`} />
                          <div className="flex items-center gap-[2px] h-4 w-24 justify-center">
                            {[...Array(12)].map((_, i) => (
                              <motion.div
                                key={i}
                                className="w-1 bg-red-500 rounded-full"
                                animate={{
                                  height: isListening ? `${Math.max(15, Math.min(100, micLevel * (0.5 + Math.random() * 0.5)))}%` : '15%'
                                }}
                                transition={{ type: 'spring', bounce: 0, duration: 0.1 }}
                              />
                            ))}
                          </div>
                          <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Mic</span>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center justify-center gap-8 mt-auto mb-8 z-10">
                      {callStatus === 'calling' ? (
                        <>
                          <button
                            onClick={handleNoPickup}
                            className="w-16 h-16 bg-[#d32f2f] hover:bg-red-700 rounded-full flex items-center justify-center transition-transform active:scale-95 shadow-lg"
                          >
                            <PhoneOff className="w-7 h-7 text-white" />
                          </button>
                          <button
                            onClick={() => {
                              if (!navigator.mediaDevices) {
                                alert("🚨 MICROPHONE ERROR: You are accessing this via a Network IP (172.x.x.x). Browsers BLOCK the microphone on insecure connections. \n\nPlease use http://localhost:3001/ instead!");
                                return;
                              }
                              handlePickUp();
                            }}
                            className="w-16 h-16 bg-[#2e7d32] hover:bg-green-700 rounded-full flex items-center justify-center transition-transform active:scale-95 shadow-lg animate-bounce"
                          >
                            <Phone className="w-7 h-7 text-white" />
                          </button>
                        </>
                      ) : (callStatus === 'connected' || callStatus === 'calling') ? (
                        <button
                          onClick={handleEndCall}
                          className="w-16 h-16 bg-[#d32f2f] hover:bg-red-700 rounded-full flex items-center justify-center transition-transform active:scale-95 shadow-lg"
                        >
                          <PhoneOff className="w-7 h-7 text-white" />
                        </button>
                      ) : null}
                    </div>

                    {callStatus === 'calling' && (
                      <p className="text-neutral-500 text-xs font-bold uppercase tracking-widest absolute bottom-8">Press</p>
                    )}
                  </div>

                  {/* Hidden elements for functionality but not visible in this specific UI view */}
                  <div className="hidden">
                    <ScrollArea className="flex-1 p-6 bg-black/20" ref={scrollRef}>
                      <div className="space-y-6">
                        {messages.map((m, i) => (
                          <div key={i} className={`flex ${m.role === 'assistant' ? 'justify-start' : 'justify-end'}`}>
                            <div className={`max-w-[85%] px-5 py-4 rounded-[1.5rem] text-sm leading-relaxed ${m.role === 'assistant' ? 'bg-neutral-800 text-white border border-white/5' : 'bg-red-600 text-white shadow-lg shadow-red-600/20'}`}>
                              {m.content}
                            </div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                    <form onSubmit={handleSendMessage}>
                      <Input value={input} onChange={e => setInput(e.target.value)} />
                    </form>
                  </div>
                </Card>
              </div>

              {/* Key Takeaways Panel (Only show when connected or ended) */}
              {(callStatus === 'connected' || callStatus === 'ended') && (
                <div className="flex-1 w-full max-w-[400px] h-full">
                  <Card className="h-full bg-neutral-900 border border-white/10 shadow-2xl overflow-hidden flex flex-col rounded-[2.5rem]">
                    <CardHeader className="bg-black/50 border-b border-white/5 p-6">
                      <div className="flex items-center justify-center w-full">
                        <div className="flex items-center gap-3">
                          <Lightbulb className="w-5 h-5 text-red-500" />
                          <CardTitle className="text-sm font-black uppercase tracking-widest text-white">Key Takeaways</CardTitle>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="flex-1 p-6 space-y-6 overflow-y-auto bg-black/20">
                      {isProcessing && callStatus === 'ended' ? (
                        <div className="flex flex-col items-center justify-center h-full space-y-4">
                          <div className="w-12 h-12 border-4 border-red-500/20 border-t-red-500 rounded-full animate-spin"></div>
                          <p className="text-sm font-bold text-neutral-400 uppercase tracking-widest animate-pulse">Extracting Deal Details...</p>
                        </div>
                      ) : (
                        brain && (
                          <div className="space-y-6">
                            {/* Final Verdict Section (Flash Card Style) */}
                            {callStatus === 'ended' && brain && (
                              <motion.div
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                className="bg-black text-white border border-red-600/30 rounded-[1.5rem] p-6 shadow-2xl space-y-6"
                              >
                                <div className="flex justify-between items-start">
                                  <div>
                                    <h2 className="text-2xl font-black uppercase tracking-tight leading-none text-red-600">Deal Result</h2>
                                    <p className="text-[10px] font-bold text-neutral-500 mt-1 tracking-widest uppercase">Summary & Memory Updated</p>
                                  </div>
                                  <div className="bg-red-600 text-white p-2 rounded-xl"><CheckCircle2 size={24} /></div>
                                </div>

                                <div className="grid grid-cols-1 gap-4">
                                  <div className="bg-neutral-900 p-4 rounded-2xl border border-white/5">
                                    <div className="grid grid-cols-2 gap-4">
                                      <div>
                                        <div className="text-[10px] font-black text-neutral-500 uppercase mb-1">Vendor Name</div>
                                        <div className="text-sm font-black text-white">{brain.vendor_name || "Unknown"}</div>
                                      </div>
                                      <div>
                                        <div className="text-[10px] font-black text-neutral-500 uppercase mb-1">Phone</div>
                                        <div className="text-sm font-black text-white">{brain.vendor_phone || "Unknown"}</div>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="bg-red-600/10 p-4 rounded-2xl border border-red-600/20">
                                    <div className="flex justify-between items-start">
                                      <div>
                                        <div className="text-[10px] font-black text-red-400 uppercase mb-1">Final Rate</div>
                                        <div className="text-2xl font-black text-red-600">₹ {brain.final_price || "TBD"}</div>
                                        <div className="text-[10px] font-bold text-red-400 mt-0.5 uppercase">For {brain.duration || constraints.durationValue} {brain.service_basis || constraints.serviceBasis}</div>
                                      </div>
                                      {brain.discount && Number(brain.discount) > 0 ? (
                                        <div className="bg-red-500/20 text-red-400 px-3 py-1 rounded-full text-xs font-black border border-red-500/30 tracking-tight">
                                          📉 Saved ₹{brain.discount}
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 mt-4">
                                  <div className="bg-neutral-900 p-3 rounded-2xl border border-white/5">
                                    <div className="text-[8px] font-black text-neutral-500 uppercase mb-0.5">Date / Time</div>
                                    <div className="text-[10px] font-black text-white">{brain.appointment_date || "TBD"} @ {brain.appointment_time || "TBD"}</div>
                                  </div>
                                  <div className="bg-neutral-900 p-3 rounded-2xl border border-white/5">
                                    <div className="text-[8px] font-black text-neutral-500 uppercase mb-0.5">Mobile Number</div>
                                    <div className="text-[10px] font-black text-white">{brain.vendor_phone || "TBD"}</div>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 mt-2">
                                  <div className="bg-neutral-900 p-3 rounded-2xl border border-white/5">
                                    <div className="text-[8px] font-black text-neutral-500 uppercase mb-0.5">Client Max Budget</div>
                                    <div className="text-[10px] font-black text-red-500">₹{constraints.maxBudget}</div>
                                  </div>
                                  <div className="bg-neutral-900 p-3 rounded-2xl border border-white/5">
                                    <div className="text-[8px] font-black text-neutral-500 uppercase mb-0.5">Vendor Name</div>
                                    <div className="text-[10px] font-black text-white">{brain.vendor_name || "Unknown"}</div>
                                  </div>
                                </div>

                                {brain.key_takeaways && brain.key_takeaways.length > 0 && (
                                  <div className="pt-4 border-t border-white/5">
                                    <div className="text-[10px] font-black text-neutral-500 uppercase mb-2">Key Takeaways</div>
                                    <div className="space-y-1">
                                      {brain.key_takeaways.slice(0, 3).map((item, idx) => (
                                        <div key={idx} className="flex gap-2 items-start text-[10px] text-neutral-300">
                                          <div className="w-1 h-1 rounded-full bg-red-600 mt-1.5" />
                                          {item}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                <Button onClick={() => setStep('config')} className="w-full py-4 bg-black text-white rounded-xl font-black text-xs hover:bg-neutral-800 transition-colors uppercase tracking-widest">Call Another Vendor</Button>
                              </motion.div>
                            )}

                            <div className="flex items-center justify-between">
                              <Label className="text-[10px] font-mono uppercase opacity-50">Status</Label>
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => updateBrain(messages)}
                                  className="h-6 text-[9px] gap-1 text-[#141414]/40 hover:text-[#141414] px-2"
                                >
                                  <History className="w-2.5 h-2.5" /> Refresh
                                </Button>
                                <Badge className={
                                  brain.status === 'Approved' ? 'bg-green-600' :
                                    brain.status === 'Call Back Later' ? 'bg-blue-600' :
                                      brain.status === 'Failed' ? 'bg-red-600' : 'bg-blue-600'
                                }>
                                  {brain.status}
                                </Badge>
                              </div>
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10px] font-mono uppercase opacity-50">Reasoning</Label>
                              <p className="text-xs text-[#141414]/80 leading-relaxed">
                                {quotaExceeded
                                  ? "Sameer is thinking hard! (Quota limit reached, retrying shortly...)"
                                  : brain.reasoning}
                              </p>
                            </div>
                            {brain.final_price && callStatus !== 'ended' && (
                              <div className="p-3 bg-green-50 border border-green-100 rounded-lg">
                                <Label className="text-[10px] font-mono uppercase text-green-700">Agreed Price</Label>
                                <p className="text-lg font-bold text-green-900">₹{brain.final_price}</p>
                              </div>
                            )}
                            {brain.detailed_logs && (
                              <div className="space-y-2">
                                <Label className="text-[10px] font-mono uppercase opacity-50">Logs</Label>
                                <ul className="space-y-1">
                                  {brain.detailed_logs.map((log, idx) => (
                                    <li key={idx} className="text-[10px] text-[#141414]/60">• {log}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        ))}
                    </CardContent>
                  </Card>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
