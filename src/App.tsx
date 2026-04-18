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
  X,
  ShieldAlert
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
import { chatWithAgent, getVendorMemory, saveCallToMemory, ai } from './services/openaiService';
import { audioService } from './services/audioService';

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
    durationValue: '',
    preferredDate: '',
    preferredTime: ''
  });
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);
  const isStudioConnectedRef = useRef(false);

  const addDebugLog = (msg: string) => {
    setDebugLogs(prev => [...prev.slice(-4), msg]);
    console.log(`[DEBUG] ${msg}`);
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
  const [insecureContext, setInsecureContext] = useState(false);

  useEffect(() => {
    if (window.location.hostname !== 'localhost' && window.location.protocol !== 'https:') {
      setInsecureContext(true);
    }
  }, []);

  const isFormValid =
    constraints.userName.trim() !== '' &&
    constraints.serviceType.trim() !== '' &&
    constraints.maxBudget > 0 &&
    constraints.location.trim() !== '' &&
    constraints.address?.trim() !== '' &&
    constraints.problemDetails?.trim() !== '' &&
    constraints.durationValue?.trim() !== '' &&
    constraints.preferredDate?.trim() !== '' &&
    constraints.preferredTime?.trim() !== '' &&
    (constraints.preferredLanguages?.length || 0) > 0;

  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const liveSessionRef = useRef<any>(null);
  const audioInputContextRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const lastUpdateRef = useRef<number>(0);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number>(0);
  const lastUserAudioTimeRef = useRef<number>(Date.now());
  const silenceNudgeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const isProcessingRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const audioQueueRef = useRef<string[]>([]);
  const isPlayingQueueRef = useRef<boolean>(false);

  // Sync ref with state
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    isProcessingRef.current = isProcessing;
  }, [isProcessing]);

  // Audio Visualizer Hook
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || callStatus !== 'connected') return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const inputData = new Uint8Array(64);
    const outputData = new Uint8Array(64);

    const draw = () => {
      animationFrameRef.current = requestAnimationFrame(draw);
      
      const width = canvas.width;
      const height = canvas.height;
      
      ctx.clearRect(0, 0, width, height);

      // Only draw if we have analysers
      if (!inputAnalyserRef.current && !outputAnalyserRef.current) return;

      if (inputAnalyserRef.current) inputAnalyserRef.current.getByteFrequencyData(inputData);
      else inputData.fill(0);
      
      if (outputAnalyserRef.current) outputAnalyserRef.current.getByteFrequencyData(outputData);
      else outputData.fill(0);

      const barWidth = width / 32;
      ctx.lineCap = 'round';
      
      for (let i = 0; i < 32; i++) {
        const inVol = (inputData[i * 2] + inputData[i*2+1]) / 2; 
        const outVol = (outputData[i * 2] + outputData[i*2+1]) / 2;
        
        const x = i * barWidth + (barWidth / 2);
        
        // Output (Sameer) - Top side, RED
        const outHeight = Math.max(2, (outVol / 255) * (height / 2));
        ctx.beginPath();
        ctx.moveTo(x, height / 2);
        ctx.lineTo(x, (height / 2) - outHeight);
        ctx.lineWidth = barWidth * 0.6;
        ctx.strokeStyle = `rgba(220, 38, 38, ${Math.max(0.2, outVol/255)})`;
        ctx.stroke();

        // Input (User) - Bottom side, WHITE
        const inHeight = Math.max(2, (inVol / 255) * (height / 2));
        ctx.beginPath();
        ctx.moveTo(x, height / 2);
        ctx.lineTo(x, (height / 2) + inHeight);
        ctx.lineWidth = barWidth * 0.6;
        ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0.2, inVol/255)})`;
        ctx.stroke();
      }
    };
    
    draw();
    
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [callStatus]);

  // MANUAL API KEY OVERRIDE
  useEffect(() => {
    const checkApiKey = () => {
      const status = (window as any).__OPENAI_KEY_STATUS__;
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

      const handshakeTimeout = setTimeout(() => {
         if (callStatus === 'calling' || callStatus === 'connected' && !isStudioConnectedRef.current) {
            addDebugLog("Handshake timed out");
            setErrorBanner("CONNECTION TIMED OUT: Please ensure your Mic is allowed and your API Key is valid.");
            setCallStatus('idle');
            audioService.stopRinging();
         }
      }, 30000);

      if (!outputAnalyserRef.current && audioContextRef.current) {
        const outAnalyser = audioContextRef.current.createAnalyser();
        outAnalyser.fftSize = 128;
        outAnalyser.connect(audioContextRef.current.destination);
        outputAnalyserRef.current = outAnalyser;
      }

      const sessionPromise = ai.live.connect({
        model: "gpt-4o-realtime-preview",
        config: {
          generationConfig: {
              // responseModalities moved out to top level in newer SDKs
          },
          responseModalities: ["AUDIO"] as any,
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Charon"
              }
            }
          } as any,
          systemInstruction: {
            parts: [{ text: getSameerSystemPrompt(constraints) }]
          },
          realtimeInputConfig: {
            automaticActivityDetection: {
              disabled: false
            }
          } as any,
        } as any,
        callbacks: {
          onopen: () => {
            console.log("✅ Live session opened successfully");
            isStudioConnectedRef.current = true;
            setIsStudioConnected(true);

            sessionPromise.then(session => {
              liveSessionRef.current = session;
              console.log("🎤 Starting microphone...");
              startMicrophone();
            });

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
                session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: nudge }] }] });
                lastUserAudioTimeRef.current = Date.now();
              }
            }, 1000);


          },
          onmessage: async (message: any) => {
            try {
              // 1. Connection Setup
              if (message.setupComplete) {
                console.log("💎 OpenAI Realtime Session Setup Complete");
                addDebugLog("Live session ready");
                
                // FINAL HANDOVER: Move to connected only when server is truly ready
                setCallStatus('connected');
                audioService.stopRinging();
                audioService.playConnectSound();

                // Clear the calling timeout
                if (typeof handshakeTimeout !== 'undefined') clearTimeout(handshakeTimeout);

                // Force context resume one last time for safety
                if (audioContextRef.current?.state === 'suspended') {
                  audioContextRef.current.resume();
                }

                // Send the initial trigger immediately after setup is complete
                const session = liveSessionRef.current;
                if (session) {
                  const triggerPrompt = `[CALL STARTED] You are now connected to the vendor. Begin the call immediately with your professional greeting. Remember: you are Sameer Basu, calling on behalf of ${constraints.userName} for ${constraints.serviceType} at ${constraints.location}. Be natural, husky, human. Start speaking NOW.`;
                  session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: triggerPrompt }] }] });
                  addDebugLog("Greeting trigger sent");
                  console.log("🚀 Initial trigger sent on setupComplete");
                }
                return;
              }

              // 2. Interruption handling
              if (message.serverContent?.interrupted) {
                console.log("⚠️ Sameer was interrupted");
                stopAllAudio();
                return;
              }

              // 3. User Transcriptions (Sameer heard you)
              const userTranscript = message.serverContent?.inputTranscription?.text ||
                message.serverContent?.userTurn?.parts?.find((p: any) => p.text)?.text;
              
              if (userTranscript) {
                console.log("🎤 Sameer heard you:", userTranscript);
                lastUserAudioTimeRef.current = Date.now();
                setMessages(prev => [...prev, { role: 'user', content: userTranscript, timestamp: Date.now() }]);
              }

              // 4. Model Turn Handling (Audio & Text)
              if (message.serverContent?.modelTurn?.parts) {
                for (const part of message.serverContent.modelTurn.parts) {
                   if (part.inlineData?.data) {
                      // Push to queue for serialized playback
                      audioQueueRef.current.push(part.inlineData.data);
                   }
                   if (part.text) {
                      const text = part.text;
                      console.log("🤖 Sameer says:", text);
                      setMessages(prev => {
                        const exists = prev.some(m => m.content === text && m.role === 'assistant');
                        if (exists) return prev;
                        return [...prev, { role: 'assistant', content: text, timestamp: Date.now() }];
                      });

                      // Extraction logic
                      setBrain(prev => {
                        const updated = { ...prev || {} } as NegotiationStatus;
                        const nameMatch = text.match(/(?:naam|name is|I am|main)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
                        if (nameMatch) updated.vendor_name = nameMatch[1];
                        const phoneMatch = text.match(/(?:0|91)?[6-9]\d{9}/);
                        if (phoneMatch) updated.vendor_phone = phoneMatch[0];
                        const priceMatch = text.match(/(?:₹|INR)\s?([\d,]+)|([\d,]+)\s*(?:rupees|rs|rupaye)/i);
                        if (priceMatch) updated.final_price = parseFloat((priceMatch[1] || priceMatch[2]).replace(',', ''));
                        return updated;
                      });
                   }
                }
              }

              if (message.serverContent?.turnComplete) {
                console.log("✅ Sameer finished his turn. Listening...");
              }
            } catch (err) {
              console.error("⚠️ Message process error:", err);
            }
          },
          onclose: (event: any) => {
            console.log("Live session closed", event);
            const reason = event.reason || "Unknown reason (likely quota or key restriction)";
            const code = event.code || "No code";
            
            addDebugLog(`Connection Closed [${code}]: ${reason}`);
            
            if (callStatus === 'calling' || callStatus === 'connected') {
              setErrorBanner(`SERVER CLOSED CONNECTION (Code ${code}): ${reason}. Ensure you are on localhost.`);
              setCallStatus('idle');
            }
            
            stopLiveSession();
            setIsStudioConnected(false);
          },
          onerror: (error: any) => {
            console.error("Live session error:", error);
            addDebugLog(`Transport Error: ${error.message || "WebSocket failed"}`);
            
            if (callStatus === 'calling' || callStatus === 'connected') {
              setErrorBanner("TRANSPORT ERROR: Check your internet and API Key permissions.");
              setCallStatus('idle');
            }
            
            stopLiveSession();
            setIsStudioConnected(false);
          }
        }
      });

      sessionPromise.catch(err => {
        addDebugLog(`Connect error: ${err.message || err.name}`);
        console.error("❌ Failed to connect to Live API:", err);
      });
      sessionPromise.then(session => {
        liveSessionRef.current = session;
      }).catch(err => {
        console.error("Session Promise Catch:", err);
      });
    } catch (error: any) {
      addDebugLog(`Connect error: ${error.message || error.name}`);
      console.error("❌ Failed to connect to Live API:", error);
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

  const startMicrophone = async () => {
    console.log("🎤 startMicrophone: Initiating high-fidelity audio stream...");
    addDebugLog("Starting microphone...");
    
    try {
      // 1. Context check & recovery
      if (!audioInputContextRef.current || audioInputContextRef.current.state === 'closed') {
        console.log("🔄 Re-initializing closed audioInputContext...");
        audioInputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      }

      // 2. HARD SYNC: Wait for resume to finish before any worklet/node logic
      if (audioInputContextRef.current.state === 'suspended') {
        console.log("⏳ Resuming audioInputContext...");
        await audioInputContextRef.current.resume();
      }

      // 3. User Permission
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      });
      mediaStreamRef.current = stream;
      console.log("✅ Microphone stream acquired");

      // 4. Load Worklet
      try {
        await audioInputContextRef.current.audioWorklet.addModule('/mic-worklet-processor.js');
      } catch (err) {
        console.error("❌ Failed to load AudioWorklet:", err);
        return;
      }

      // 5. Construct Nodes
      const source = audioInputContextRef.current.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(audioInputContextRef.current, 'mic-worklet-processor');
      
      const analyser = audioInputContextRef.current.createAnalyser();
      analyser.fftSize = 64;
      inputAnalyserRef.current = analyser;

      workletNode.port.onmessage = (e) => {
        if (!liveSessionRef.current || isMuted) return;

        const { type, buffer, volume } = e.data;
        if (type === 'pcm') {
          // Send to visualizer
          setMicLevel(volume * 1000);
          if (volume > 0.005) {
             lastUserAudioTimeRef.current = Date.now();
          }

          try {
            // High-speed PCM-16 to Base64 mapping
            const uint8Array = new Uint8Array(buffer);
            const binaryString = String.fromCharCode.apply(null, uint8Array as any);
            const base64Data = btoa(binaryString);

            if (liveSessionRef.current && liveSessionRef.current.sendRealtimeInput) {
              liveSessionRef.current.sendRealtimeInput([{
                mimeType: 'audio/pcm;rate=16000',
                data: base64Data
              }]);
            }
          } catch (err) {
            console.error("Transmission error:", err);
          }
        }
      };

      source.connect(analyser); 
      analyser.connect(workletNode); 
      workletNodeRef.current = workletNode;
      setIsListening(true);
      addDebugLog("Microphone is LIVE");
    } catch (err: any) {
      console.error("❌ startMicrophone error:", err);
      setErrorBanner(`Microphone Error: ${err.message}`);
      setMicPermissionError(true);
    }
  };




  const stopMicrophone = () => {
    setIsListening(false);
    inputAnalyserRef.current = null;
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (audioInputContextRef.current) {
      audioInputContextRef.current.close().catch(() => {});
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
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }

      const audioContext = audioContextRef.current;
      if (audioContext.state === 'suspended' || audioContext.state === 'interrupted') {
        await audioContext.resume();
      }

      const binaryString = atob(base64Data);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = binaryString.charCodeAt(i);

      const audioBuffer = audioContext.createBuffer(1, len / 2, 24000);
      const channelData = audioBuffer.getChannelData(0);
      const view = new DataView(bytes.buffer);

      for (let i = 0; i < len / 2; i++) {
        const sample = view.getInt16(i * 2, true);
        channelData[i] = sample / 32768;
      }

      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      
      const outNode = outputAnalyserRef.current || audioContext.destination;
      source.connect(outNode);

      const currentTime = audioContext.currentTime;
      const lookAhead = 0.1; 
      const scheduleTime = Math.max(currentTime + lookAhead, nextStartTimeRef.current);
      
      source.start(scheduleTime);
      nextStartTimeRef.current = scheduleTime + audioBuffer.duration;

      audioSourcesRef.current.push(source);
      source.onended = () => {
        audioSourcesRef.current = audioSourcesRef.current.filter(s => s !== source);
      };
    } catch (e) {
      console.error("❌ Audio playback error:", e);
    }
  };

  useEffect(() => {
    if (callStatus === 'connected') {
      const interval = setInterval(() => {
        if (!isPlayingQueueRef.current && audioQueueRef.current.length > 0) {
          const chunk = audioQueueRef.current.shift();
          if (chunk) {
             isPlayingQueueRef.current = true;
             playPcmAudio(chunk).finally(() => {
                isPlayingQueueRef.current = false;
             });
          }
        }
      }, 10);
      return () => clearInterval(interval);
    }
  }, [callStatus]);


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
    // PROACTIVE PERMISSION: Trigger getUserMedia as soon as 'Dial' is clicked
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(t => t.stop()); // Verification only
      console.log("✅ Mic permission verified during Dialing phase");
    } catch (e) {
      console.error("❌ Mic permission denied during Dialing:", e);
      setErrorBanner("MIC ACCESS REQUIRED: Please click the 'Lock' icon in your browser and allow Microphone access to proceed.");
      setMicPermissionError(true);
      audioService.stopRinging();
      setStep('config');
      return;
    }

    // Success: Start audio feedback
    setMicPermissionError(false);
    audioService.playDialTone();
    audioService.startRinging();

    // Initialize AudioContexts during user gesture SYNCHRONOUSLY
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume().catch(console.error);
    }

    if (!audioInputContextRef.current) {
      audioInputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    }
    if (audioInputContextRef.current.state === 'suspended') {
      audioInputContextRef.current.resume().catch(console.error);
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
    setCallStatus('calling');
    audioService.stopRinging(); // Stop ringing INSTANTLY on user gesture


    // Initialize AudioContexts during user gesture SYNCHRONOUSLY
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume().catch(console.error);
    }

    if (!audioInputContextRef.current) {
      audioInputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    }
    if (audioInputContextRef.current.state === 'suspended') {
      audioInputContextRef.current.resume().catch(console.error);
    }

    if (isVoiceEnabled) {
      console.log("📲 Multi-stage ignition... stopping ring, then starting live session");
      // Give the OS 100ms to register the audio context resume before hitting the API
      setTimeout(() => {
        startLiveSession();
      }, 100);
    } else {
      console.warn("Studio Voice disabled, text only mode.");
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
    } catch (error) {
      console.error("Agent error:", error);
    } finally {
      setIsProcessing(false);
    }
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
                  {(window as any).__OPENAI_KEY_STATUS__?.found ? 'VALID' : 'MISSING'}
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

      {insecureContext && (
        <div className="fixed inset-0 bg-black/95 z-[10000] flex items-center justify-center p-6 backdrop-blur-xl">
          <div className="max-w-md w-full bg-red-600 rounded-[2rem] p-8 text-center shadow-[0_0_50px_rgba(220,38,38,0.5)] border-4 border-white/20">
            <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <ShieldAlert className="w-10 h-10 text-white animate-bounce" />
            </div>
            <h2 className="text-3xl font-black text-white uppercase tracking-tighter mb-4 leading-none">Security Block</h2>
            <p className="text-white/90 font-medium mb-8 leading-relaxed">
              Browsers block microphone access on insecure network IPs (<span className="font-mono bg-black/20 px-1 rounded">{window.location.hostname}</span>).
              <br/><br/>
              To negotiate, you <strong>MUST</strong> use the safe local address:
            </p>
            <Button 
                onClick={() => window.location.href = `http://localhost:${window.location.port}/`}
                className="w-full bg-white text-red-600 hover:bg-neutral-100 font-black text-lg py-8 rounded-2xl shadow-xl transition-all active:scale-95"
            >
                OPEN ON LOCALHOST
            </Button>
            <p className="text-white/50 text-[10px] mt-6 leading-none">Your security is our priority. Insecure connections are not allowed.</p>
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
                        <input
                          ref={dateInputRef}
                          type="date"
                          value={constraints.preferredDate || ''}
                          onChange={e => setConstraints(prev => ({ ...prev, preferredDate: e.target.value }))}
                          className="bg-black/50 border border-white/5 rounded-2xl p-4 pr-12 focus:border-red-600 outline-none text-white w-full h-12"
                          style={{ colorScheme: 'dark' }}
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
                        <input
                          ref={timeInputRef}
                          type="time"
                          value={constraints.preferredTime || ''}
                          onChange={e => setConstraints(prev => ({ ...prev, preferredTime: e.target.value }))}
                          className="bg-black/50 border border-white/5 rounded-2xl p-4 pr-12 focus:border-red-600 outline-none text-white w-full h-12"
                          style={{ colorScheme: 'dark' }}
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Basis <span className="text-red-500">*</span></Label>
                      <select
                        value={constraints.serviceBasis}
                        onChange={e => setConstraints(prev => ({ ...prev, serviceBasis: e.target.value }))}
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white appearance-none"
                      >
                        <option value="Hourly" className="bg-black text-white">Per Hour</option>
                        <option value="Monthly" className="bg-black text-white">Monthly</option>
                        <option value="Daily" className="bg-black text-white">Daily</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Duration ({constraints.serviceBasis}) <span className="text-red-500">*</span></Label>
                      <input
                        type="number"
                        value={constraints.durationValue}
                        onChange={e => setConstraints(prev => ({ ...prev, durationValue: e.target.value }))}
                        placeholder="e.g. 5"
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">User Name <span className="text-red-500">*</span></Label>
                      <input 
                        value={constraints.userName} 
                        onChange={e => setConstraints(prev => ({ ...prev, userName: e.target.value }))} 
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12" 
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Service Required <span className="text-red-500">*</span></Label>
                      <input 
                        value={constraints.serviceType} 
                        onChange={e => setConstraints(prev => ({ ...prev, serviceType: e.target.value }))} 
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12" 
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Max Budget (₹) <span className="text-red-500">*</span></Label>
                      <input 
                        type="number" 
                        value={constraints.maxBudget || ''} 
                        onChange={e => setConstraints(prev => ({ ...prev, maxBudget: parseInt(e.target.value) || 0 }))} 
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12" 
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Location <span className="text-red-500">*</span></Label>
                      <input 
                        value={constraints.location} 
                        onChange={e => setConstraints(prev => ({ ...prev, location: e.target.value }))} 
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12" 
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Full Address <span className="text-red-500">*</span></Label>
                      <input 
                        value={constraints.address || ''} 
                        onChange={e => setConstraints(prev => ({ ...prev, address: e.target.value }))} 
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12" 
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Problem Details <span className="text-red-500">*</span></Label>
                      <input 
                        value={constraints.problemDetails || ''} 
                        onChange={e => setConstraints(prev => ({ ...prev, problemDetails: e.target.value }))} 
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12" 
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-[10px] uppercase font-black text-neutral-500">Vendor Phone (For Memory) <span className="text-gray-400 font-normal italic">(Optional)</span></Label>
                      <input 
                        value={constraints.vendorPhone || ''} 
                        onChange={e => setConstraints(prev => ({ ...prev, vendorPhone: e.target.value }))} 
                        placeholder="e.g. 9876543210" 
                        className="w-full bg-black/50 border border-white/5 rounded-2xl p-4 focus:border-red-600 outline-none text-white h-12" 
                      />
                    </div>
                  </div>
                  <div className="space-y-4">
                    <Label className="text-[10px] uppercase font-black text-neutral-500">Preferred Languages <span className="text-red-500">*</span></Label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {LANGUAGES.map(lang => (
                        <div key={lang.id} className="flex items-center space-x-2">
                          <Checkbox id={lang.id} checked={constraints.preferredLanguages?.includes(lang.id)} onCheckedChange={(checked) => {
                            setConstraints(prev => {
                              const current = prev.preferredLanguages || [];
                              return { ...prev, preferredLanguages: checked ? [...current, lang.id] : current.filter(id => id !== lang.id) };
                            });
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
                        {callStatus === 'calling' ? (isStudioConnected ? `Connecting to Sameer...` : `Calling vendor for ${constraints.serviceType}...`) :
                          callStatus === 'connected' ? `Connected - ${constraints.serviceType}` :
                            'Call Ended'}
                      </p>
                      {callStatus === 'connected' && isVoiceEnabled && (
                        <div className="flex flex-col items-center justify-center w-full max-w-[200px] mx-auto mt-4">
                           <canvas 
                             ref={canvasRef} 
                             width={400} 
                             height={100} 
                             className="w-full h-16 opacity-80"
                           />
                           <div className="flex items-center gap-4 mt-2 text-[8px] uppercase tracking-widest font-bold">
                             <div className="flex items-center gap-1 text-red-500"><div className="w-2 h-2 rounded-full bg-red-500"></div> SAMEER</div>
                             <div className="flex items-center gap-1 text-white"><div className="w-2 h-2 rounded-full bg-white"></div> YOU</div>
                           </div>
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
