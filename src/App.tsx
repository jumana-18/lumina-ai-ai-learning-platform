import React, { useState, useEffect, useRef } from "react";
import {
  Upload,
  BookOpen,
  FileText,
  CheckCircle,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Accessibility,
  AlertCircle,
  Calendar,
  Flame,
  Sparkles,
  Clock,
  Plus,
  Trash,
  User,
  Loader2,
  RotateCcw,
  Check,
  HelpCircle,
  ChevronRight,
  Sparkle,
  Moon,
  Sun
} from "lucide-react";
import { Note, Flashcard, QuizQuestion, Reminder, AccessibilityConfigs, ActivityLog, LearningStats } from "./types";
import {
  loadAccessibilityConfigs,
  saveAccessibilityConfigs,
  loadNotes,
  saveNotes,
  loadReminders,
  saveReminders,
  loadActivityLogs,
  saveActivityLogs,
  TTSController
} from "./utils";
import {
  signOut,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile
} from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  query,
  orderBy
} from "firebase/firestore";
import { auth, db, OperationType, handleFirestoreError } from "./firebase";

let alarmAudioInterval: any = null;

const startAlarmSound = () => {
  if (alarmAudioInterval) {
    clearInterval(alarmAudioInterval);
    alarmAudioInterval = null;
  }
  
  // Tone generator every 1.2s
  const playBeep = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const time = audioCtx.currentTime;
      // create double beep
      const osc1 = audioCtx.createOscillator();
      const gain1 = audioCtx.createGain();
      osc1.frequency.setValueAtTime(680, time);
      osc1.connect(gain1);
      gain1.connect(audioCtx.destination);
      gain1.gain.setValueAtTime(0.2, time);
      osc1.start(time);
      osc1.stop(time + 0.15);
      
      const osc2 = audioCtx.createOscillator();
      const gain2 = audioCtx.createGain();
      osc2.frequency.setValueAtTime(680, time + 0.25);
      osc2.connect(gain2);
      gain2.connect(audioCtx.destination);
      gain2.gain.setValueAtTime(0.2, time + 0.25);
      osc2.start(time + 0.25);
      osc2.stop(time + 0.4);
    } catch (err) {
      console.log("Audio play blocked/error", err);
    }
  };
  
  playBeep(); // Play immediately
  alarmAudioInterval = setInterval(playBeep, 1200);
};

const stopAlarmSound = () => {
  if (alarmAudioInterval) {
    clearInterval(alarmAudioInterval);
    alarmAudioInterval = null;
  }
};

const sendGmailEmail = async (toEmail: string, subject: string, bodyHtml: string, accessToken: string) => {
  const mail = [
    `To: ${toEmail}`,
    `Subject: ${subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/html; charset=utf-8`,
    ``,
    bodyHtml
  ].join('\r\n');
  
  // base64url encode format required by Gmail API send message raw parameter
  const encodedMail = btoa(unescape(encodeURIComponent(mail)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const response = await fetch("https://www.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ raw: encodedMail })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gmail API response error ${response.status}: ${errText}`);
  }

  return await response.json();
};

export default function App() {
  // ==========================================
  // STATE MANAGEMENT
  // ==========================================
  const [activeTab, setActiveTab] = useState<"dashboard" | "upload" | "study" | "reminders">("dashboard");
  const [notes, setNotes] = useState<Note[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);

  // Custom Cloud Database Auth States (Phase 3 with Firebase)
  const [currentUser, setCurrentUser] = useState<any>(() => {
    try {
      const saved = localStorage.getItem("lumina_currentUser");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authToken, setAuthToken] = useState<string | null>(() => {
    return localStorage.getItem("lumina_authToken") || null;
  });
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authNickname, setAuthNickname] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");

  // Secure Firestore database loaders
  const loadNotesFromDb = async (userId: string) => {
    const path = `users/${userId}/notes`;
    try {
      const q = query(collection(db, "users", userId, "notes"));
      const querySnapshot = await getDocs(q);
      const dbNotes: Note[] = [];
      querySnapshot.forEach((docSnap) => {
        dbNotes.push(docSnap.data() as Note);
      });
      setNotes(dbNotes);
      if (dbNotes.length > 0) {
        setSelectedNote(dbNotes[0]);
      } else {
        setSelectedNote(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  };

  const loadRemindersFromDb = async (userId: string) => {
    const path = `users/${userId}/reminders`;
    try {
      const q = query(collection(db, "users", userId, "reminders"));
      const querySnapshot = await getDocs(q);
      const dbReminders: Reminder[] = [];
      querySnapshot.forEach((docSnap) => {
        dbReminders.push(docSnap.data() as Reminder);
      });
      setReminders(dbReminders);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  };

  const loadLogsFromDb = async (userId: string) => {
    const path = `users/${userId}/logs`;
    try {
      const q = query(collection(db, "users", userId, "logs"));
      const querySnapshot = await getDocs(q);
      const dbLogs: ActivityLog[] = [];
      querySnapshot.forEach((docSnap) => {
        dbLogs.push(docSnap.data() as ActivityLog);
      });
      setActivityLogs(dbLogs);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  };
  
  // OCR & Generation states
  const [isProcessingOCR, setIsProcessingOCR] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [isGeneratingMaterial, setIsGeneratingMaterial] = useState<string | null>(null); // "summary", "flashcards", "quiz", "explanation" etc.
  
  // Accessibility Configuration State
  const [accessibility, setAccessibility] = useState<AccessibilityConfigs>({
    highContrast: false,
    fontSizeMultiplier: 1.0,
    screenReaderInteractive: true
  });

  // TTS State
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);
  const [highlightedCharRange, setHighlightedCharRange] = useState<{ start: number; end: number } | null>(null);
  const [currentSpeechCharIndex, setCurrentSpeechCharIndex] = useState<number>(0);
  const activeTextBeingSpokenRef = useRef<string>("");

  // New Reminder Form State
  const [newReminderTitle, setNewReminderTitle] = useState("");
  const [newReminderTime, setNewReminderTime] = useState("09:00");
  const [newReminderDays, setNewReminderDays] = useState<string[]>(["Mon"]);
  const [newReminderType, setNewReminderType] = useState<"in-app" | "email">("in-app");

  // Interactive Quiz state
  const [activeQuizQuestions, setActiveQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizScoreSubmitted, setQuizScoreSubmitted] = useState(false);

  // Active custom mock alert trigger for accessibility audio feedback
  const [toastNotification, setToastNotification] = useState<{ text: string; type: "success" | "info" | "alert" } | null>(null);

  // References
  const fileInputRef = useRef<HTMLInputElement>(null);

  // GMail Send & Ringing alarm state variables
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(null);
  const [activeRingingAlarm, setActiveRingingAlarm] = useState<Reminder | null>(null);
  const [triggeredAlarmsList, setTriggeredAlarmsList] = useState<string[]>([]);
  const [lastEmailSendError, setLastEmailSendError] = useState<string | null>(null);

  // ==========================================
  // INITIAL LOAD & EFFECTS
  // ==========================================
  useEffect(() => {
    const runInit = async () => {
      // Load accessibility configs
      const initialConfigs = loadAccessibilityConfigs();
      setAccessibility(initialConfigs);
    };
    runInit();

    // Firebase Auth session listener to restore user profile immediately and securely
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setAuthToken(firebaseUser.uid);
        localStorage.setItem("lumina_authToken", firebaseUser.uid);

        // Fetch User profile document from Firestore safely
        const userRef = doc(db, "users", firebaseUser.uid);
        try {
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            const profileData = userSnap.data();
            setCurrentUser(profileData);
            localStorage.setItem("lumina_currentUser", JSON.stringify(profileData));
          } else {
            // Profile fallback
            const defaultProfile = {
              id: firebaseUser.uid,
              email: firebaseUser.email || "",
              nickname: "Active Student",
              learningStreak: 1,
              totalStudyHours: 0.5
            };
            setCurrentUser(defaultProfile);
            localStorage.setItem("lumina_currentUser", JSON.stringify(defaultProfile));
          }
        } catch (err) {
          console.error("Failed to fetch user snapshot from Firestore", err);
          // Try to recover cached profile during offline or startup phase
          const cachedProfile = localStorage.getItem("lumina_currentUser");
          if (cachedProfile) {
            try {
              setCurrentUser(JSON.parse(cachedProfile));
            } catch (_) {
              // Ignore
            }
          } else {
            const defaultProfile = {
              id: firebaseUser.uid,
              email: firebaseUser.uid,
              nickname: "Active Student",
              learningStreak: 1,
              totalStudyHours: 0.5
            };
            setCurrentUser(defaultProfile);
          }
        }

        // Fetch user data from subcollections securely with local offline fallbacks
        try {
          await Promise.all([
            loadNotesFromDb(firebaseUser.uid),
            loadRemindersFromDb(firebaseUser.uid),
            loadLogsFromDb(firebaseUser.uid)
          ]);
        } catch (err) {
          console.warn("Failed to synchronize with Firestore on load, falling back to local cached storage.", err);
          
          const localNotes = loadNotes();
          setNotes(localNotes);
          setReminders(loadReminders());
          setActivityLogs(loadActivityLogs());
          if (localNotes.length > 0) {
            setSelectedNote(localNotes[0]);
          } else {
            setSelectedNote(null);
          }
          
          triggerToast("Currently running in offline/local cached mode.", "info");
        }
      } else {
        // Logged out / Guest Mode fallback
        setAuthToken(null);
        setCurrentUser(null);
        localStorage.removeItem("lumina_authToken");
        localStorage.removeItem("lumina_currentUser");

        const localNotes = loadNotes();
        setNotes(localNotes);
        setReminders(loadReminders());
        setActivityLogs(loadActivityLogs());
        if (localNotes.length > 0) {
          setSelectedNote(localNotes[0]);
        } else {
          setSelectedNote(null);
        }
      }
    });

    // Load voices for Web Speech Synthesis
    const loadVoices = () => {
      const voices = TTSController.getVoices();
      setAvailableVoices(voices);
      if (voices.length > 0) {
        // Default to a natural standard voice if possible
        const defaultVoice = voices.find(v => v.lang.includes("US") || v.lang.includes("GB")) || voices[0];
        setSelectedVoice(defaultVoice);
      }
    };
    
    loadVoices();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    // Clean up voice speaking on unmount
    return () => {
      unsubscribe();
      TTSController.stop();
    };
  }, []);

  // Background Real-Time Alarm Monitor Loop
  useEffect(() => {
    // Check alarms every 10 seconds
    const intervalId = setInterval(() => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      const currentTimeStr = `${hh}:${mm}`;

      // Day mapping e.g., ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
      const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const currentDay = weekdays[now.getDay()];

      reminders.forEach((rem) => {
        // If alarm qualifies
        if (
          rem.active &&
          rem.time === currentTimeStr &&
          rem.days.includes(currentDay)
        ) {
          // Construct persistent unique trigger ID for today to prevent double firing in the same minute
          const dateStr = now.toISOString().split("T")[0]; // YYYY-MM-DD
          const triggerId = `${rem.id}-${dateStr}-${currentTimeStr}`;

          if (!triggeredAlarmsList.includes(triggerId)) {
            // Register as triggered immediately
            setTriggeredAlarmsList((prev) => [...prev, triggerId]);

            // Track action in Activity logs
            addLog("Alarm Fired", `Alarm triggered automatically: "${rem.title}"`);

            // Now, act!
            if (rem.type === "in-app") {
              // Trigger loud alarm beep and open fullscreen overlay modal
              setActiveRingingAlarm(rem);
              startAlarmSound();
              triggerToast(`⏰ ALARM: "${rem.title}" is ringing!`, "alert");
            } else if (rem.type === "email") {
              // Email Study Reminders
              triggerToast(`📨 Revision schedule triggered. Dispatching email reminder...`, "info");
              
              if (gmailAccessToken) {
                // Construct beautiful responsive HTML email
                const subject = `📖 Time to Study: "${rem.title}" - Lumina AI Revision Notification`;
                const appUrl = window.location.origin;
                const bodyHtml = `
                  <div style="font-family: 'Inter', system-ui, -apple-system, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff; color: #1e293b;">
                    <div style="text-align: center; margin-bottom: 24px;">
                      <span style="font-size: 32px;">⏰</span>
                      <h1 style="font-size: 24px; font-weight: 800; color: #0ea5e9; margin: 8px 0 0 0; letter-spacing: -0.025em;">Lumina AI Study Alarm</h1>
                      <p style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; tracking-wider: 0.05em; margin: 4px 0 0 0;">Active Learning Reminder Engine</p>
                    </div>
                    
                    <div style="background-color: #f0f9ff; border: 1px solid #bae6fd; padding: 20px; border-radius: 12px; margin-bottom: 24px;">
                      <h2 style="font-size: 18px; font-weight: 700; color: #0369a1; margin: 0 0 8px 0;">${rem.title}</h2>
                      <p style="font-size: 14px; line-height: 1.5; color: #0c4a6e; margin: 0;">It is currently <strong>${rem.time}</strong>. Your scheduled study session has arrived! Take 15 minutes to review your handwriting scans, summaries, and flashcards to maximize active recall.</p>
                    </div>

                    <div style="margin-bottom: 24px; text-align: center;">
                      <a href="${appUrl}" target="_blank" style="display: inline-block; background-color: #0ea5e9; color: #ffffff; font-weight: 700; font-size: 14px; text-decoration: none; padding: 12px 24px; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(14, 165, 233, 0.2);">
                        Open My Learning Workspace 🚀
                      </a>
                    </div>

                    <div style="border-top: 1px solid #f1f5f9; padding-top: 16px; font-size: 12px; color: #64748b; line-height: 1.5;">
                      <p style="margin: 0 0 8px 0;"><strong>Active Habit:</strong> Consistent, bite-sized repetitions are 5x more effective than cramming before an exam.</p>
                      <p style="margin: 0;">This automated reminder was triggered because you set a revision alarm for these days: <em>${rem.days.join(", ")}</em>.</p>
                    </div>

                    <div style="margin-top: 32px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px dashed #e2e8f0; padding-top: 16px;">
                      <p style="margin: 0;">© 2026 Lumina AI • Built with Premium Google Cloud Engineering</p>
                    </div>
                  </div>
                `;

                // Send email
                sendGmailEmail(currentUser?.email || "jjjumanaaaa@gmail.com", subject, bodyHtml, gmailAccessToken)
                  .then(() => {
                    triggerToast(`📨 Revision email sent successfully to ${currentUser?.email || "associated email"}!`, "success");
                    addLog("Email Reminder Sent", `Successfully sent reminder email to ${currentUser?.email || "jjjumanaaaa@gmail.com"}`);
                  })
                  .catch((err) => {
                    console.error("Gmail send error:", err);
                    setLastEmailSendError(err.message || String(err));
                    triggerToast(`⚠️ Failed to send revision email. Verify your Gmail session.`, "alert");
                  });
              } else {
                // Access token is missing or expired, notify user with toast
                triggerToast(`⚠️ Gmail reminder skipped: Gmail authorization needed in application workspace.`, "alert");
                addLog("Email Delivery Blocked", "Unauthenticated Gmail session - authorize in interface settings");
              }
            }
          }
        }
      });
    }, 10000);

    return () => {
      clearInterval(intervalId);
      stopAlarmSound();
    };
  }, [reminders, gmailAccessToken, triggeredAlarmsList, currentUser]);

  // Syncing helpers with Firestore/Auth backend database (Phase 3)
  const syncSingleNoteToDb = async (note: Note) => {
    if (!authToken) return;
    const path = `users/${authToken}/notes/${note.id}`;
    try {
      const noteToSync = note.userId ? note : { ...note, userId: authToken };
      await setDoc(doc(db, "users", authToken, "notes", note.id), noteToSync);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const syncSingleReminderToDb = async (reminder: Reminder) => {
    if (!authToken) return;
    const path = `users/${authToken}/reminders/${reminder.id}`;
    try {
      const reminderToSync = reminder.userId ? reminder : { ...reminder, userId: authToken };
      await setDoc(doc(db, "users", authToken, "reminders", reminder.id), reminderToSync);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const syncLogToDb = async (log: ActivityLog) => {
    if (!authToken) return;
    const path = `users/${authToken}/logs/${log.id}`;
    try {
      const logToSync = log.userId ? log : { ...log, userId: authToken };
      await setDoc(doc(db, "users", authToken, "logs", log.id), logToSync);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  // Save changes to storage
  const updateNotesAndSync = (updated: Note[], forceNoteToSync?: Note) => {
    setNotes(updated);
    saveNotes(updated);

    if (authToken) {
      if (forceNoteToSync) {
        syncSingleNoteToDb(forceNoteToSync);
      } else {
        updated.forEach(n => syncSingleNoteToDb(n));
      }
    }
  };

  const updateRemindersAndSync = (updated: Reminder[], reminderToSync?: Reminder) => {
    setReminders(updated);
    saveReminders(updated);

    if (authToken && reminderToSync) {
      syncSingleReminderToDb(reminderToSync);
    }
  };

  const addLog = (action: string, details: string) => {
    const newLog: ActivityLog = {
      id: "log-" + Date.now(),
      userId: authToken || undefined,
      action,
      details,
      timestamp: new Date().toLocaleTimeString()
    };
    const updated = [newLog, ...activityLogs].slice(0, 30);
    setActivityLogs(updated);
    saveActivityLogs(updated);

    if (authToken) {
      syncLogToDb(newLog);
    }
  };

  // --- AUTH SECTOR ACTIONS (PHASE 3) ---

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope("https://www.googleapis.com/auth/gmail.send");
      const result = await signInWithPopup(auth, provider);
      const u = result.user;

      if (!u.email) {
        throw new Error("Unable to retrieve email from your Gmail account. A verified email is required to log in.");
      }

      const emailVal = u.email.toLowerCase().trim();
      if (!emailVal.endsWith("@gmail.com")) {
        throw new Error("Only Gmail addresses (@gmail.com) are allowed to access this platform.");
      }

      // Extract and cache access token for sending study reminders
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential && credential.accessToken) {
        setGmailAccessToken(credential.accessToken);
        addLog("Gmail Services Enabled", "Authorized and cached Gmail email-sending token");
      }

      // Build profile and insert/verify in Firestore safely
      const profileData = {
        id: u.uid,
        email: emailVal,
        nickname: u.displayName || "Active Student",
        learningStreak: 1,
        totalStudyHours: 0.5,
        createdAt: new Date().toLocaleString(),
        updatedAt: new Date().toLocaleString()
      };

      const userRef = doc(db, "users", u.uid);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        await setDoc(userRef, profileData);
      }

      setIsAuthOpen(false);
      triggerToast(`Successfully signed in. Welcome, ${u.displayName || "Active Student"}!`, "success");
    } catch (err: any) {
      setAuthError(err.message || "An unexpected error occurred during Gmail sign-in.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthorizeGmailOnly = async () => {
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope("https://www.googleapis.com/auth/gmail.send");
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential && credential.accessToken) {
        setGmailAccessToken(credential.accessToken);
        triggerToast("Gmail accounts authorized successfully! Automated study emails are now ACTIVE.", "success");
        addLog("Gmail Sending Authorized", "Linked Gmail sending credentials on demand.");
      } else {
        triggerToast("Failed to retrieve Google credentials token. Try again.", "alert");
      }
    } catch (err: any) {
      triggerToast(err.message || "Failed to authorize Gmail credentials.", "alert");
    }
  };

  const handleManualAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const emailVal = authEmail.toLowerCase().trim();
    if (!emailVal.endsWith("@gmail.com")) {
      setAuthError("Only Gmail addresses (@gmail.com) are allowed to sign in or register on this platform.");
      return;
    }

    if (authPassword.length < 6) {
      setAuthError("Password must be at least 6 characters long.");
      return;
    }

    setAuthLoading(true);

    try {
      if (authMode === "register") {
        if (!authNickname.trim()) {
          setAuthError("Please provide a nickname.");
          setAuthLoading(false);
          return;
        }

        const result = await createUserWithEmailAndPassword(auth, emailVal, authPassword);
        const name = authNickname.trim();
        await updateProfile(result.user, { displayName: name });

        const profileData = {
          id: result.user.uid,
          email: emailVal,
          nickname: name,
          learningStreak: 1,
          totalStudyHours: 0.5,
          createdAt: new Date().toLocaleString(),
          updatedAt: new Date().toLocaleString()
        };

        const userRef = doc(db, "users", result.user.uid);
        await setDoc(userRef, profileData);

        setIsAuthOpen(false);
        triggerToast(`Welcome to Lumina AI, ${name}! Your account has been registered.`, "success");
      } else {
        const result = await signInWithEmailAndPassword(auth, emailVal, authPassword);
        setIsAuthOpen(false);
        triggerToast(`Welcome back, ${result.user.displayName || "Active Student"}!`, "success");
      }
    } catch (err: any) {
      let friendlyError = err.message || "Authentication failed.";
      if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" || err.code === "auth/user-not-found") {
        friendlyError = "Invalid Gmail address or password. Please verify your credentials.";
      } else if (err.code === "auth/email-already-in-use") {
        friendlyError = "This Gmail address is already registered on this platform.";
      }
      setAuthError(friendlyError);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogOutClient = async () => {
    try {
      await signOut(auth);
      triggerToast("Logged out of cloud session. Returned to local workspace.", "info");
    } catch (err: any) {
      console.error("Failed to sign out", err);
    }
  };

  const triggerToast = (text: string, type: "success" | "info" | "alert" = "success") => {
    setToastNotification({ text, type });
    setTimeout(() => {
      setToastNotification(null);
    }, 5000);
  };

  // ==========================================
  // OCR UPLOAD PIPELINE
  // ==========================================
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate size and format
    if (!["image/png", "image/jpeg", "image/jpg"].includes(file.type)) {
      setOcrError("Incompatible format: Please upload a valid JPG, PNG or JPEG image.");
      return;
    }

    setIsProcessingOCR(true);
    setOcrError(null);
    addLog("Note upload initiated", `File name: ${file.name}`);

    try {
      // 1. Read file as Base64 to render preview and package for server OCR
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onloadend = () => resolve(reader.result as string);
      });
      reader.readAsDataURL(file);
      const base64Data = await base64Promise;

      // 2. Call our robust backend API route to pass image to Gemini for dual OCR and text correction
      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64Data,
          mimeType: file.type
        })
      });

      if (!response.ok) {
        throw new Error("Our AI was unable to transcribe this image. Please ensure the handwriting is visible.");
      }

      const result = await response.json();
      
      const newNote: Note = {
        id: "note-" + Date.now(),
        title: file.name.substring(0, file.name.lastIndexOf(".")) || file.name,
        originalImage: base64Data,
        extractedText: result.text || "No text could be extracted.",
        createdAt: new Date().toLocaleString()
      };

      const updatedNotes = [newNote, ...notes];
      updateNotesAndSync(updatedNotes);
      setSelectedNote(newNote);
      addLog("OCR extraction completed", `Transcribed: "${newNote.title}" successfully.`);
      triggerToast(`Transcribed ${newNote.title}! You can now generate study aids.`, "success");
      
      // Auto-switch tab to study helper view
      setActiveTab("study");
    } catch (err: any) {
      console.error(err);
      setOcrError(err.message || "Failed to process the note photo.");
    } finally {
      setIsProcessingOCR(false);
    }
  };

  // ==========================================
  // GENERATIVE STUDY AIDS (GEMINI CALLS)
  // ==========================================
  const generateStudyMaterial = async (type: "summary" | "flashcards" | "quiz" | "explanation") => {
    if (!selectedNote) return;

    setIsGeneratingMaterial(type);
    addLog(`Generating study ${type}`, `Processing material for "${selectedNote.title}"`);

    try {
      const response = await fetch("/api/generate-materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noteText: selectedNote.extractedText,
          type
        })
      });

      if (!response.ok) {
        throw new Error(`Failed to generate ${type}`);
      }

      const result = await response.json();
      const updatedNotes = notes.map((n) => {
        if (n.id === selectedNote.id) {
          const updatedNote = { ...n };
          if (type === "summary") {
            updatedNote.summary = result.output;
          } else if (type === "flashcards") {
            try {
              updatedNote.flashcards = JSON.parse(result.output);
            } catch {
              updatedNote.flashcards = [];
            }
          } else if (type === "quiz") {
            try {
              updatedNote.quiz = JSON.parse(result.output);
            } catch {
              updatedNote.quiz = [];
            }
          } else if (type === "explanation") {
            updatedNote.simplifiedExplanation = result.output;
          }
          return updatedNote;
        }
        return n;
      });

      updateNotesAndSync(updatedNotes);
      
      // Find the freshly updated note and select it to refresh active panels
      const targetNote = updatedNotes.find((n) => n.id === selectedNote.id);
      if (targetNote) {
        setSelectedNote(targetNote);
        if (type === "quiz" && targetNote.quiz) {
          // Initialize active quiz list
          setActiveQuizQuestions(targetNote.quiz.map(q => ({ ...q, selectedAnswer: undefined, isCorrect: undefined })));
          setQuizScoreSubmitted(false);
        }
      }

      addLog(`Study aid ready`, `Generated ${type} for "${selectedNote.title}"`);
      triggerToast(`Wonderful! Your custom ${type} is ready.`, "success");
    } catch (err: any) {
      console.error(err);
      triggerToast(`Error generating ${type}: Placed in fallback storage.`, "alert");
    } finally {
      setIsGeneratingMaterial(null);
    }
  };

  // ==========================================
  // CONVERGED USER STUDY METRICS MATH
  // ==========================================
  const totalNotes = notes.length;
  const streakDays = currentUser ? (currentUser.learningStreak || 0) : 0;
  const totalMasteredFlashcards = notes.reduce((acc, note) => {
    return acc + (note.flashcards?.filter(f => f.status === "mastered").length || 0);
  }, 0);
  
  const totalQuizzesCompleted = notes.reduce((acc, note) => {
    return acc + (note.quiz ? 1 : 0);
  }, 0);

  // ==========================================
  // INTERACTIVE FLASHCARD CARD ACTIONS
  // ==========================================
  const [flippedCardIndices, setFlippedCardIndices] = useState<{ [key: number]: boolean }>({});
  
  const handleToggleFlip = (index: number) => {
    setFlippedCardIndices(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const handleUpdateFlashcardStatus = (noteId: string, cardIndex: number, status: "mastered" | "review") => {
    const updatedNotes = notes.map((note) => {
      if (note.id === noteId && note.flashcards) {
        const cards = [...note.flashcards];
        cards[cardIndex] = { ...cards[cardIndex], status };
        return { ...note, flashcards: cards };
      }
      return note;
    });

    updateNotesAndSync(updatedNotes);
    // Refresh selected view
    const match = updatedNotes.find(n => n.id === noteId);
    if (match) setSelectedNote(match);
    
    addLog(`Flashcard updated`, `Marked card as ${status}`);
    triggerToast(status === "mastered" ? "Saved to Mastered Pile! Keep going!" : "Marked for custom review.", "info");
  };

  // ==========================================
  // QUIZ HANDLING ACTIONS
  // ==========================================
  const handleSelectQuizAnswer = (qIndex: number, option: string) => {
    if (quizScoreSubmitted) return;
    const nextQuestions = [...activeQuizQuestions];
    nextQuestions[qIndex].selectedAnswer = option;
    setActiveQuizQuestions(nextQuestions);
  };

  const handleSubmitQuizAnswers = () => {
    let correctCount = 0;
    const processed = activeQuizQuestions.map((q) => {
      const isCorrect = q.selectedAnswer === q.correctAnswer;
      if (isCorrect) correctCount++;
      return { ...q, isCorrect };
    });
    
    setActiveQuizQuestions(processed);
    setQuizScoreSubmitted(true);
    addLog("Quiz submitted", `Scored ${correctCount}/${activeQuizQuestions.length}`);
    triggerToast(`Quiz completed! You scored ${correctCount}/${activeQuizQuestions.length}.`, "success");
  };

  // ==========================================
  // TIMED STUDY REMINDERS ALARMS ACTIONS
  // ==========================================
  const formatTo12Hour = (timeStr: string) => {
    if (!timeStr || !timeStr.includes(":")) return "";
    const [hStr, mStr] = timeStr.split(":");
    let h = parseInt(hStr, 10);
    if (isNaN(h)) return timeStr;
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12;
    if (h === 0) h = 12;
    return `${h}:${mStr} ${ampm}`;
  };

  const setReminderAMPM = (target: "AM" | "PM") => {
    if (!newReminderTime || !newReminderTime.includes(":")) return;
    const [hStr, mStr] = newReminderTime.split(":");
    let h = parseInt(hStr, 10);
    if (isNaN(h)) return;
    if (target === "AM" && h >= 12) {
      h -= 12;
    } else if (target === "PM" && h < 12) {
      h += 12;
    }
    const newHStr = String(h).padStart(2, "0");
    setNewReminderTime(`${newHStr}:${mStr}`);
  };

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReminderTitle.trim()) return;

    const newRem: Reminder = {
      id: "rem-" + Date.now(),
      title: newReminderTitle,
      time: newReminderTime,
      days: newReminderDays,
      type: newReminderType,
      active: true
    };

    const updated = [newRem, ...reminders];
    updateRemindersAndSync(updated);
    
    // Connect with backend schedule registration service
    fetch("/api/register-reminder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newRem.title,
        time: newRem.time,
        type: newRem.type
      })
    }).catch(err => console.log("Reminder registered inside system logs"));

    addLog("Reminder programmed", `Set alarm: "${newRem.title}"`);
    triggerToast(`Study alarm "${newRem.title}" set successfully!`, "success");

    // Reset fields
    setNewReminderTitle("");
    setNewReminderTime("09:00");
  };

  const handleToggleReminderActive = (id: string) => {
    const updated = reminders.map((rem) => {
      if (rem.id === id) {
        return { ...rem, active: !rem.active };
      }
      return rem;
    });
    updateRemindersAndSync(updated);
    addLog("Alarm status changed", "Toggled state");
  };

  const handleDeleteReminder = async (id: string) => {
    const updated = reminders.filter((rem) => rem.id !== id);
    setReminders(updated);
    saveReminders(updated);

    if (authToken) {
      const path = `users/${authToken}/reminders/${id}`;
      try {
        await deleteDoc(doc(db, "users", authToken, "reminders", id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }

    addLog("Alarm removed", "Deleted reminder entry");
    triggerToast("Study alarm deleted.", "info");
  };

  const handleDeleteNote = async (id: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation(); // Avoid selecting note when clicking delete inside the item
    }
    const updated = notes.filter((n) => n.id !== id);
    setNotes(updated);
    saveNotes(updated);

    if (selectedNote?.id === id) {
      setSelectedNote(updated.length > 0 ? updated[0] : null);
    }

    if (authToken) {
      const path = `users/${authToken}/notes/${id}`;
      try {
        await deleteDoc(doc(db, "users", authToken, "notes", id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }

    addLog("Note removed", "Deleted paper scan from library");
    triggerToast("Note deleted from library.", "info");
  };

  const handleToggleDay = (day: string) => {
    if (newReminderDays.includes(day)) {
      setNewReminderDays(newReminderDays.filter(d => d !== day));
    } else {
      setNewReminderDays([...newReminderDays, day]);
    }
  };

  // ==========================================
  // TEXT TO SPEECH (TTS) AUDIO CONTROLS
  // ==========================================
  const speakActiveNoteText = (text: string, startFromCharIndex: number = 0) => {
    if (!text) return;
    setIsSpeaking(true);
    setIsSpeechPaused(false);
    activeTextBeingSpokenRef.current = text;
    
    const textToSpeak = startFromCharIndex > 0 ? text.substring(startFromCharIndex) : text;
    
    TTSController.speak(
      textToSpeak,
      selectedVoice,
      speechRate,
      (start, length) => {
        const absoluteStart = startFromCharIndex + start;
        setHighlightedCharRange({ start: absoluteStart, end: absoluteStart + length });
        setCurrentSpeechCharIndex(absoluteStart);
      },
      () => {
        setIsSpeaking(false);
        setHighlightedCharRange(null);
        setCurrentSpeechCharIndex(0);
      }
    );
    addLog("Text-To-Speech Initiated", "Audio reading of notes started");
  };

  // Automatically restart voice synthesis when rate or voice changes, so that the speed slider and accent dropdown react immediately
  useEffect(() => {
    if (isSpeaking && !isSpeechPaused && activeTextBeingSpokenRef.current) {
      TTSController.stop();
      speakActiveNoteText(activeTextBeingSpokenRef.current, currentSpeechCharIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speechRate, selectedVoice]);

  const togglePauseResumeTTS = () => {
    if (isSpeechPaused) {
      TTSController.resume();
      setIsSpeechPaused(false);
    } else {
      TTSController.pause();
      setIsSpeechPaused(true);
    }
  };

  const stopActiveTTS = () => {
    TTSController.stop();
    setIsSpeaking(false);
    setIsSpeechPaused(false);
    setHighlightedCharRange(null);
    setCurrentSpeechCharIndex(0);
    activeTextBeingSpokenRef.current = "";
    addLog("Speech Playback Stopped", "TTS voice canceled");
  };

  // ==========================================
  // THEME & ACCESSIBILITY CONTROLS SYNC
  // ==========================================
  const toggleHighContrast = () => {
    const updated = { ...accessibility, highContrast: !accessibility.highContrast };
    setAccessibility(updated);
    saveAccessibilityConfigs(updated);
    addLog("Dark mode settings toggled", `Dark Mode: ${updated.highContrast}`);
    triggerToast(`Aesthetic Dark Mode is now ${updated.highContrast ? "ON" : "OFF"}.`, "info");
  };

  const scaleFontSize = () => {
    const sizes = [1.0, 1.15, 1.3, 1.5];
    const currentIndex = sizes.indexOf(accessibility.fontSizeMultiplier);
    const nextIndex = (currentIndex + 1) % sizes.length;
    const updated = { ...accessibility, fontSizeMultiplier: sizes[nextIndex] };
    setAccessibility(updated);
    saveAccessibilityConfigs(updated);
    addLog("Font size scale altered", `Size multiplier: ${updated.fontSizeMultiplier}x`);
    triggerToast(`Font scale adjusted to ${updated.fontSizeMultiplier * 100}%.`, "info");
  };

  // ==========================================
  // HELPERS FOR SPEECH HIGHLIGHTING (Dyslexia-friendly)
  // ==========================================
  const renderHighlightedTextSegment = (text: string) => {
    if (!highlightedCharRange || !isSpeaking) return text;
    
    const { start, end } = highlightedCharRange;
    const before = text.substring(0, start);
    const active = text.substring(start, end);
    const after = text.substring(end);

    return (
      <>
        {before}
        <strong className="bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100 rounded px-0.5 transition-colors duration-100 underline decoration-amber-500 decoration-2">
          {active}
        </strong>
        {after}
      </>
    );
  };

  const cleanTextDisplay = (str: string) => {
    if (!str) return "";
    return str
      .replace(/\*{1,3}/g, "") // remove bold/italic asterisks
      .replace(/#{1,6}\s?/g, "") // remove hashes
      .replace(/`{1,3}/g, "") // remove ticks
      .replace(/^-\s?/gm, "• ") // replace hyphens in listing rows with formatted bullet points
      .trim();
  };
  // RENDER DYNAMIC THEME CLASSES
  // ==========================================
  const containerClass = `min-h-screen transition-colors duration-200 ${
    accessibility.highContrast
      ? "bg-[#0B132B] text-slate-100 selection:bg-sky-500/30 selection:text-white"
      : "bg-[#F4F9FF] text-slate-900 selection:bg-sky-100"
  } font-sans`;

  const cardClass = `rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm border transition-all ${
    accessibility.highContrast
      ? "bg-[#111C33] border-[#1C2541] text-slate-100 shadow-md hover:border-[#3A506B]/60"
      : "bg-white border-slate-100 text-slate-800 hover:shadow-md/50"
  } ${accessibility.screenReaderInteractive ? "focus-within:ring-4 focus-within:ring-sky-400" : ""}`;

  const inputClass = `w-full rounded-2xl px-4 py-3 border outline-none transition-all ${
    accessibility.highContrast
      ? "bg-[#1C2541] border-[#3A506B]/50 text-slate-100 focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
      : "border-slate-200 bg-slate-50 focus:bg-white focus:border-sky-500 focus:ring-1 focus:ring-sky-400 text-slate-800"
  }`;

  const buttonPrimary = `px-6 py-3 rounded-xl font-bold shadow-sm active:scale-95 transition-all inline-flex items-center justify-center gap-2 ${
    accessibility.highContrast
      ? "bg-sky-500 hover:bg-sky-600 text-white shadow-lg shadow-sky-950/40"
      : "bg-sky-500 hover:bg-sky-600 text-white shadow-lg shadow-sky-100"
  }`;

  const buttonSecondary = `px-6 py-3 rounded-xl font-bold border transition-all active:scale-95 inline-flex items-center justify-center gap-2 ${
    accessibility.highContrast
      ? "bg-[#1C2541] hover:bg-[#222E50] border-[#3A506B]/40 text-slate-200"
      : "bg-white hover:bg-sky-50 border-slate-200 text-slate-700 shadow-sm"
  }`;

  const headerClass = `sticky top-0 z-40 backdrop-blur-md border-b shadow-xs transition-all ${
    accessibility.highContrast
      ? "bg-[#0B132B]/95 border-[#1C2541] text-slate-100"
      : "bg-white/95 border-slate-200/80 text-slate-900"
  }`;

  const dividerClass = `my-6 border-t ${accessibility.highContrast ? "border-[#1C2541]" : "border-slate-200"}`;

  const statCardClass = `p-4 sm:p-5 rounded-xl sm:rounded-2xl border transition-all ${
    accessibility.highContrast
      ? "bg-[#111C33] border-[#1C2541] text-slate-100 shadow-none hover:border-[#3A506B]/50"
      : "bg-white border-slate-100 shadow-sm hover:shadow-md text-slate-850"
  }`;

  return (
    <div className={containerClass} style={{ fontSize: `${accessibility.fontSizeMultiplier}rem` }}>
      
      {/* AUTHENTICATION CLOUD SYNCRONIZATION MODAL OVERLAY (PHASE 3) */}
      {isAuthOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 shadow-2xl" role="dialog" aria-modal="true">
          <div className={`p-8 rounded-3xl max-w-md w-full shadow-2xl flex flex-col gap-6 border transition-all ${
            accessibility.highContrast ? "bg-black border-2 border-white text-white" : "bg-white border-slate-100 text-slate-800"
          }`}>
            <div className="flex items-center justify-between">
              <h2 className={`text-2xl font-black tracking-tight flex items-center gap-2 ${accessibility.highContrast ? "text-sky-400 animate-none" : "text-sky-950"}`}>
                {authMode === "login" ? "Sign In" : "Register"}
                <Sparkles className="text-sky-500" size={18} />
              </h2>
              <button
                onClick={() => setIsAuthOpen(false)}
                className={`p-1 px-3 border rounded-xl font-bold transition-all hover:scale-105 active:scale-95 ${
                  accessibility.highContrast 
                    ? "border-white bg-black hover:bg-slate-900 text-white" 
                    : "border-slate-200 hover:bg-slate-100 text-slate-400"
                }`}
                title="Close modal dialog"
              >
                ✕
              </button>
            </div>

            <p className={`text-xs ${accessibility.highContrast ? "text-slate-200" : "text-slate-500 font-medium"}`}>
              Access real-time backups of cloud summaries, flashcards, and revision alarms.
            </p>

            {authError && (
              <div className="text-xs font-bold p-3 bg-red-100/50 text-red-650 rounded-2xl border border-red-200">
                ⚠️ {authError}
              </div>
            )}

            {/* GOOGLE SIGN IN BUTTON */}
            <button
              onClick={handleGoogleSignIn}
              disabled={authLoading}
              className="w-full py-3.5 px-6 rounded-2xl bg-[#1E293B] hover:bg-[#334155] text-white font-bold transition flex items-center justify-center gap-3 active:scale-95 disabled:opacity-50 shadow-md text-sm"
            >
              <svg className="w-4 h-4 fill-current text-white shrink-0" viewBox="0 0 24 24">
                <path d="M12.24 10.285V13.4h6.887C18.2 15.614 15.645 18 12.24 18c-3.86 0-7-3.14-7-7s3.14-7 7-7c1.71 0 3.27.61 4.5 1.625l2.437-2.437C17.312 1.696 14.933 1 12.24 1c-5.523 0-10 4.477-10 10s4.477 10 10 10c5.786 0 9.61-4.068 9.61-9.78 0-.663-.06-1.296-.17-1.935H12.24z"/>
              </svg>
              Login with Gmail
            </button>

            <div className="flex items-center gap-3">
              <div className={`flex-1 h-[1px] ${accessibility.highContrast ? "bg-white" : "bg-slate-200"}`}></div>
              <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">or use Gmail manually</span>
              <div className={`flex-1 h-[1px] ${accessibility.highContrast ? "bg-white" : "bg-slate-200"}`}></div>
            </div>

            {/* MANUAL AUTH FORM */}
            <form onSubmit={handleManualAuthSubmit} className="space-y-4">
              {authMode === "register" && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Your Username/Nickname</label>
                  <input
                    type="text"
                    required
                    value={authNickname}
                    onChange={(e) => setAuthNickname(e.target.value)}
                    placeholder="e.g. StudyPro"
                    className={inputClass}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Gmail Account Address</label>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className={inputClass}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Password</label>
                <input
                  type="password"
                  required
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className={`w-full py-4 px-6 rounded-2xl text-white font-bold transition shadow-lg active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 ${
                  accessibility.highContrast ? "bg-sky-500 hover:bg-sky-600" : "bg-[#0ea5e9] hover:bg-sky-600 shadow-sky-100"
                }`}
              >
                {authLoading ? (
                  <>
                    <Loader2 className="animate-spin text-white shrink-0" size={16} /> Connecting...
                  </>
                ) : authMode === "login" ? (
                  "Login with Gmail Account"
                ) : (
                  "Create Gmail-only Account"
                )}
              </button>
            </form>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === "login" ? "register" : "login");
                  setAuthError(null);
                }}
                className={`text-xs font-bold hover:underline transition-colors ${accessibility.highContrast ? "text-sky-400" : "text-sky-600"}`}
              >
                {authMode === "login" ? "Need a Gmail-only account? Sign Up" : "Already registered? Login here"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* ACCESS ACCESSIBILITY FLOATING WIDGET (WCAG Mandatory Quick Tool) */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2">
        <button
          onClick={toggleHighContrast}
          className="p-3 bg-sky-500 hover:bg-sky-600 text-white rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95 flex items-center justify-center border-2 border-sky-450/20"
          title={accessibility.highContrast ? "Switch to Aesthetic Light Mode" : "Switch to Aesthetic Dark Mode"}
          aria-label="Toggle Aesthetic Dark Mode"
        >
          {accessibility.highContrast ? <Sun size={20} className="text-amber-300" /> : <Moon size={20} className="text-white" />}
        </button>
      </div>

      {/* ACCESS DYNAMIC NOTIFICATION DISK BAR */}
      {toastNotification && (
        <div
          role="alert"
          aria-live="assertive"
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 rounded-2xl shadow-xl py-3.5 px-6 border flex items-center gap-3 animate-bounce transition-all ${
            accessibility.highContrast
              ? "bg-[#111C33] border-sky-500/30 text-sky-100"
              : "bg-sky-950 text-white border-sky-700/80"
          }`}
        >
          <AlertCircle size={20} className="text-sky-400" />
          <span className="font-bold text-sm">{toastNotification.text}</span>
        </div>
      )}

      {/* ==========================================
          ACCESSIBLE APP NAVIGATION HEADER
          ========================================== */}
      <header className={headerClass}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          
          <div className="flex items-center justify-between w-full md:w-auto gap-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accessibility.highContrast ? "border border-slate-700 bg-[#1C2541]" : "bg-sky-500"}`}>
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-white w-6 h-6 drop-shadow-sm"
                >
                  <path d="M8 3.5v12A2.5 2.5 0 0 0 10.5 18H17" />
                  <path d="M12 7.5v5A1.5 1.5 0 0 0 13.5 14H16" opacity="0.5" strokeWidth="2.5" />
                </svg>
              </div>
              <div>
                <h1 className={`text-xl font-extrabold tracking-tight ${accessibility.highContrast ? "text-white" : "text-slate-900"}`}>
                  Lumina AI
                </h1>
                <p className={`text-[10px] font-bold tracking-wide uppercase ${accessibility.highContrast ? "text-sky-450 font-mono" : "text-sky-600/80"}`}>
                  Learning Skills Platform
                </p>
              </div>
            </div>

            {/* Quick Mobile Auth Button (Inline on Right Side) */}
            <div className="flex md:hidden">
              {currentUser ? (
                <button
                  onClick={handleLogOutClient}
                  className={`text-xs px-3 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1 active:scale-95 shadow-xs ${
                    accessibility.highContrast ? "border-2 border-white bg-black text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                  }`}
                  title="Sign out"
                >
                  <User size={12} className={accessibility.highContrast ? "text-sky-400" : "text-sky-500"} />
                  <span>Out</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    setAuthError(null);
                    setIsAuthOpen(true);
                  }}
                  className={`text-xs px-3 py-1.5 font-bold rounded-xl transition-all flex items-center gap-1 active:scale-95 shadow-sm ${
                    accessibility.highContrast
                      ? "border-2 border-sky-400 bg-black text-sky-450"
                      : "bg-sky-500 hover:bg-sky-600 text-white shadow-sky-100"
                  }`}
                >
                  <User size={12} />
                  <span>Sync</span>
                </button>
              )}
            </div>
          </div>

          {/* WCAG Accessible On-Header Hot Buttons (Row 2 on mobile, floating right row on desktop) */}
          <div className="flex items-center justify-between md:justify-end gap-2 w-full md:w-auto">
            <button
              onClick={scaleFontSize}
              className={`text-xs px-3 py-2 rounded-xl border font-bold transition-colors flex-1 md:flex-initial text-center ${
                accessibility.highContrast ? "border-white bg-black hover:bg-slate-900 text-white" : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-705 shadow-sm"
              }`}
              title="Scale Font Size (Standard to Accessible Huge)"
              aria-label="Change Text Font Size scale"
            >
              Font Scale: <strong>{accessibility.fontSizeMultiplier}x</strong>
            </button>

            {/* Desktop-Only Login / Account Switcher */}
            <div className="hidden md:flex items-center gap-2">
              {currentUser ? (
                <div className="flex items-center gap-2 ml-1">
                  <div className="flex flex-col text-right">
                    <span className={`text-xs font-bold ${accessibility.highContrast ? "text-white" : "text-slate-800"}`}>
                      {currentUser.nickname}
                    </span>
                    <span className={`text-[10px] uppercase font-bold tracking-wider ${accessibility.highContrast ? "text-sky-400" : "text-sky-600"}`}>
                      Cloud Active
                    </span>
                  </div>
                  <button
                    onClick={handleLogOutClient}
                    className={`text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 active:scale-95 shadow-xs ${
                      accessibility.highContrast ? "border-2 border-white bg-black hover:bg-slate-900 text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                    }`}
                    title="Sign out of database session"
                  >
                    <User size={14} className={accessibility.highContrast ? "text-sky-400" : "text-sky-505"} />
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setAuthError(null);
                    setIsAuthOpen(true);
                  }}
                  className={`text-xs px-4 py-2 font-bold rounded-xl transition-all flex items-center gap-1.5 active:scale-95 shadow-sm ${
                    accessibility.highContrast
                      ? "border-2 border-sky-400 bg-black hover:bg-slate-900 text-sky-400"
                      : "bg-sky-500 hover:bg-sky-600 text-white shadow-sky-100"
                  }`}
                  title="Authenticate to synchronize study materials with server database Schema"
                >
                  <User size={14} />
                  Sign In / Sync
                </button>
              )}
            </div>
          </div>
        </div>

        {/* MAIN NAVIGATION TAB LIST - Beautiful custom tracker buttons from Vibrant Theme */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-2 overflow-x-auto scrollbar-none flex">
          <nav className="flex gap-1.5 sm:gap-2 font-semibold bg-slate-100/80 p-1.5 rounded-2xl max-w-fit min-w-max mb-2" aria-label="Main Application Sections">
            {[
              { id: "dashboard", label: "Dashboard" },
              { id: "upload", label: "Upload Notes" },
              { id: "study", label: "Study Assistant" },
              { id: "reminders", label: "Reminders" }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as any);
                  addLog(`Section changed`, `Navigated to ${tab.label}`);
                }}
                className={`py-2 px-4 sm:px-5 transition-all text-xs font-bold rounded-xl outline-none focus:ring-2 focus:ring-sky-500 ${
                  activeTab === tab.id
                    ? accessibility.highContrast
                      ? "border-sky-400 text-sky-400 font-bold bg-black"
                      : "bg-sky-50 text-sky-700 border border-sky-100/50 shadow-xs"
                    : "text-slate-600 hover:bg-white hover:text-slate-900 border border-transparent"
                }`}
                aria-current={activeTab === tab.id ? "page" : undefined}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* ==========================================
          MAIN AREA CONTENT
          ========================================== */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 md:py-8">
        
        {/* VIEW 1: METRICS & STUDY DASHBOARD */}
        {activeTab === "dashboard" && (
          <div className="space-y-8 animated-view">
            
            {/* INSPIRATIONAL GREETING & STREAK WELCOME BAR */}
            <div className={cardClass}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-1">
                  <h2 className={`text-2xl md:text-3xl font-extrabold tracking-tight flex items-center gap-2 ${accessibility.highContrast ? "text-white" : "text-slate-900"}`}>
                    {currentUser ? `Welcome back, ${currentUser.nickname || "Student"}!` : "Welcome to Lumina AI!"} <Sparkle size={22} className="text-sky-500 animate-pulse" />
                  </h2>
                  <p className={accessibility.highContrast ? "text-slate-300" : "text-slate-500 font-medium mt-1"}>
                    {currentUser 
                      ? "Your study library, streaks, and focus metrics are securely synchronized." 
                      : "Login with your email at the top right to start tracking streaks and backing up your materials."}
                  </p>
                </div>
                {currentUser && (
                  <div className={`flex items-center gap-4 bg-gradient-to-br from-sky-500 to-sky-600 rounded-2xl text-white p-5 shadow-lg ${accessibility.highContrast ? "shadow-none" : "shadow-sky-100"}`}>
                    <Flame className="text-amber-300 animate-bounce" size={28} />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider opacity-75 mb-0.5">Pro Study Streak</div>
                      <div className="text-2xl font-black">{streakDays} <span className="text-lg">🔥</span></div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* STATS BENTO MATRIX */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              
              <div className={statCardClass}>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Notes Scanned</p>
                <h3 className="text-4xl font-black text-sky-500 mt-2 font-mono-accessible">{totalNotes}</h3>
                <p className={`text-xs font-bold mt-1.5 ${currentUser ? "text-emerald-500" : "text-slate-400"}`}>
                  {currentUser ? "Synced to Cloud DB" : "Local draft notebook"}
                </p>
              </div>

              <div className={statCardClass}>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Mastered Cards</p>
                <h3 className="text-4xl font-black text-sky-500 mt-2 font-mono-accessible">{totalMasteredFlashcards}</h3>
                <p className="text-slate-400 text-xs font-bold mt-1.5">
                  {currentUser ? "Cross-device synced" : "Active in local browser"}
                </p>
              </div>

              <div className={statCardClass}>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Tests Challenged</p>
                <h3 className="text-4xl font-black text-sky-500 mt-2 font-mono-accessible">{totalQuizzesCompleted}</h3>
                <p className="text-slate-400 text-xs font-bold mt-1.5">
                  {currentUser ? "Cloud historical record" : "Temporary score session"}
                </p>
              </div>

              <div className={statCardClass}>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Streak</p>
                <h3 className={`text-4xl font-black mt-2 font-mono-accessible ${streakDays > 0 ? "text-orange-500" : "text-slate-400"}`}>
                  {streakDays} <span className="text-xl">🔥</span>
                </h3>
                <p className="text-slate-400 text-xs font-bold mt-1.5">
                  {currentUser ? "Daily progress logged" : "Login to enable tracker"}
                </p>
              </div>

            </div>

            {/* GRID OF TWO PANELS (LIBRARY PREVIEW & RECENT ACTIVITY) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              
              {/* CURRENT NOTES LIBRARY (SPAN-2) */}
              <div className={`lg:col-span-2 rounded-3xl p-6 flex flex-col border shadow-sm ${
                accessibility.highContrast ? "bg-[#111C33] border-[#1C2541] text-slate-100" : "bg-white border-slate-100 text-slate-800"
              }`}>
                <div className="flex items-center justify-between mb-5">
                  <h3 className={`text-lg font-extrabold ${accessibility.highContrast ? "text-white" : "text-slate-900"}`}>My Study Library ({notes.length})</h3>
                  <button
                    onClick={() => setActiveTab("upload")}
                    className={`text-xs font-bold hover:underline flex items-center gap-1 ${accessibility.highContrast ? "text-sky-400" : "text-sky-500"}`}
                  >
                    Upload New Lesson <ChevronRight size={14} />
                  </button>
                </div>

                {notes.length === 0 ? (
                  <div className={`text-center py-16 border border-dashed rounded-2xl flex-1 flex flex-col justify-center items-center ${
                    accessibility.highContrast ? "border-slate-800 bg-[#0E172B]" : "border-slate-200 bg-slate-50"
                  }`}>
                    <p className="text-slate-500 text-sm font-medium">Your study notebook is currently empty.</p>
                    <button onClick={() => setActiveTab("upload")} className={`text-xs border py-1.5 px-4 rounded-xl font-bold mt-3 ${
                      accessibility.highContrast ? "bg-[#1C2541] border-[#3A506B]/50 text-slate-200 hover:bg-[#222E50]" : "bg-sky-50 border-sky-100 text-sky-700 hover:bg-sky-100/60"
                    }`}>Upload your first notebook</button>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[350px] overflow-y-auto pr-2 flex-1">
                    {notes.map((note) => (
                      <div
                        key={note.id}
                        onClick={() => {
                          setSelectedNote(note);
                          setActiveTab("study");
                          addLog("Selected Note from Library", `Opened "${note.title}"`);
                        }}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 outline-none ${
                          accessibility.highContrast ? "hover:bg-[#1C2541]/50" : "hover:bg-slate-50"
                        } ${
                          selectedNote?.id === note.id
                            ? accessibility.highContrast ? "border-sky-500 bg-sky-950/20" : "border-sky-500 bg-sky-50/20"
                            : accessibility.highContrast ? "border-[#1C2541] bg-[#0E172B]/60" : "border-slate-100/80 bg-slate-50/50"
                        }`}
                      >
                        <div className="flex items-center gap-4 w-full sm:w-auto">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm uppercase ${
                            accessibility.highContrast ? "bg-sky-950/40 text-sky-450 border border-sky-500/25" : "bg-sky-100 text-sky-650"
                          }`}>
                            {note.title.charAt(0)}
                          </div>
                          <div>
                            <h4 className={`font-bold text-sm leading-tight ${accessibility.highContrast ? "text-slate-100" : "text-slate-800"}`}>{note.title}</h4>
                            <p className="text-[10px] text-slate-400 uppercase font-black tracking-wider mt-0.5">Scanned • {note.createdAt}</p>
                          </div>
                        </div>

                        <div className="flex gap-1.5 items-center flex-wrap" onClick={(e) => e.stopPropagation()}>
                          {note.summary && <span className="text-[10px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-lg">Summary</span>}
                          {note.flashcards && <span className="text-[10px] bg-sky-100 text-sky-800 font-bold px-2 py-0.5 rounded-lg">Cards ({note.flashcards.length})</span>}
                          {note.quiz && <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded-lg">Quiz</span>}
                          <button
                            onClick={() => {
                              setSelectedNote(note);
                              setActiveTab("study");
                              addLog("Selected Note from Library", `Opened "${note.title}"`);
                            }}
                            className={`flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-extrabold px-3 py-1.5 rounded-xl transition-all shadow-xs border ${
                              accessibility.highContrast
                                ? "bg-sky-900/30 border-sky-450 text-sky-400 hover:bg-sky-900"
                                : "bg-sky-50 border-sky-100/50 text-sky-700 hover:bg-sky-100 hover:scale-[1.02]"
                            }`}
                            title="Open note in Study Assistant"
                          >
                            <Play size={10} className="fill-current" />
                            <span>Study</span>
                          </button>
                          <button
                            onClick={(e) => handleDeleteNote(note.id, e)}
                            className={`p-1.5 rounded-lg transition ${
                              accessibility.highContrast ? "text-slate-400 hover:text-red-400 hover:bg-slate-900" : "text-slate-405 hover:text-red-500 hover:bg-red-50"
                            }`}
                            title="Delete note from workspace"
                          >
                            <Trash size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* RECENT ACTIVITY & CHRONO AUDIT LOGS - Gradient styled container */}
              <div className={`rounded-3xl border p-6 flex flex-col shadow-sm ${
                accessibility.highContrast ? "bg-[#111C33] border-[#1C2541] text-slate-100" : "bg-white border-slate-100 text-slate-800"
              }`}>
                <h3 className={`text-lg font-extrabold mb-4 ${accessibility.highContrast ? "text-white" : "text-slate-900"}`}>Session Activity Logs</h3>
                <div className="space-y-4 max-h-[350px] overflow-y-auto pr-2 flex-1">
                  {activityLogs.length === 0 ? (
                    <p className="text-slate-500 text-sm text-center py-12">No recent sessions registered.</p>
                  ) : (
                    activityLogs.map((log) => (
                      <div key={log.id} className="flex gap-3 text-xs border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                        <div className="pt-0.5">
                          <div className={`w-2.5 h-2.5 rounded-full mt-1 ${accessibility.highContrast ? "bg-sky-400" : "bg-sky-500"}`}></div>
                        </div>
                        <div className="flex-1">
                          <div className="flex justify-between items-start gap-2">
                            <strong className={`font-bold ${accessibility.highContrast ? "text-slate-200" : "text-slate-800"}`}>{log.action}</strong>
                            <span className="text-[10px] text-slate-400 font-mono shrink-0">{log.timestamp}</span>
                          </div>
                          <p className={`mt-0.5 leading-relaxed ${accessibility.highContrast ? "text-slate-400" : "text-slate-500"}`}>{log.details}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* VIEW 2: NOTE UPLOAD CARD */}
        {activeTab === "upload" && (
          <div className="space-y-8 animated-view max-w-3xl mx-auto">
            
            <div className={cardClass}>
              <h2 className={`text-xl md:text-2xl font-black mb-2 ${accessibility.highContrast ? "text-white" : "text-slate-900"}`}>Upload Handwritten Notes</h2>
              <p className={`text-sm mb-6 ${accessibility.highContrast ? "text-slate-300" : "text-slate-500 font-medium"}`}>
                Select a photo of your handwritten or printed notes. The app will capture the text and format it into clean study material.
              </p>

              {/* DRAG AND DROP ZONE container */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-3xl p-10 text-center cursor-pointer transition-all ${
                  ocrError
                    ? "border-red-400 bg-red-50/20"
                    : accessibility.highContrast
                    ? "border-slate-800 hover:bg-[#1E293B]/40 bg-[#0E172B]"
                    : "border-sky-250 hover:border-sky-305 hover:bg-sky-50/40 bg-sky-50/20"
                }`}
              >
                <input
                  type="file"
                  id="imageUpload"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept="image/png, image/jpeg, image/jpg"
                  className="hidden"
                />
                
                <div className="flex flex-col items-center gap-4">
                  <div className={`p-5 rounded-full ${accessibility.highContrast ? "bg-[#1C2541] text-sky-400" : "bg-sky-50 text-sky-600"}`}>
                    <Upload size={32} />
                  </div>
                  <div>
                    <p className={`font-extrabold text-base ${accessibility.highContrast ? "text-white" : "text-slate-800"}`}>Drag and drop file or click to browse</p>
                    <p className="text-xs text-slate-400 mt-1.5 max-w-xs mx-auto leading-relaxed">Accepts PNG, JPG or JPEG sheets. Capture from mobile cameras supported.</p>
                  </div>
                </div>
              </div>

              {/* TRANSCRIBING STATE spinner */}
              {isProcessingOCR && (
                <div className={`mt-6 p-6 border rounded-2xl flex flex-col items-center gap-4 text-center ${
                  accessibility.highContrast ? "border-slate-800 bg-[#0E172B]/60" : "border-sky-100 bg-sky-50/20"
                }`}>
                  <Loader2 className="animate-spin text-sky-500" size={36} />
                  <div>
                    <h4 className={`font-bold text-sm ${accessibility.highContrast ? "text-white" : "text-slate-800"}`}>Processing Note...</h4>
                    <p className="text-xs text-slate-500 mt-1">Reading the text and formatting the layout.</p>
                  </div>
                </div>
              )}

              {/* ERROR ALERT BOX */}
              {ocrError && (
                <div className="mt-6 p-4 bg-red-50 text-red-800 border border-red-200 rounded-xl text-sm flex items-start gap-2">
                  <AlertCircle size={18} className="shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Processing Error: </span>
                    {ocrError}
                  </div>
                </div>
              )}

              <div className={dividerClass}></div>

              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-100 border border-amber-200 text-amber-900 rounded-lg text-xs shrink-0 font-bold">INFO</div>
                <p className="text-xs text-slate-500">
                  Your notes will be read aloud by our built-in voice helper.
                </p>
              </div>

            </div>

          </div>
        )}

        {/* VIEW 3: ACTIVE SYSTEM STUDY HUB & SPEECH SYNTHESIS */}
        {activeTab === "study" && (
          <div className="space-y-8 animated-view">
            
            {/* FILE SELECTION DROPDOWN */}
            <div className={cardClass}>
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <BookOpen className="text-sky-500 shrink-0" size={24} />
                  <div className="w-full">
                    <label htmlFor="noteSelector" className="sr-only">Choose note to revise</label>
                    <select
                      id="noteSelector"
                      value={selectedNote?.id || ""}
                      onChange={(e) => {
                        const match = notes.find((n) => n.id === e.target.value);
                        if (match) {
                          setSelectedNote(match);
                          addLog("Changed Active Note", `Switched study to: "${match.title}"`);
                        }
                      }}
                      className={`bg-transparent border-0 font-black text-lg outline-none cursor-pointer focus:ring-2 focus:ring-sky-500 ${
                        accessibility.highContrast ? "text-sky-400" : "text-sky-600"
                      }`}
                    >
                      {notes.length === 0 ? (
                        <option value="">(No notes uploaded yet)</option>
                      ) : (
                        notes.map((note) => (
                          <option key={note.id} value={note.id} className={accessibility.highContrast ? "bg-[#111C33] text-white" : "bg-white text-slate-800"}>
                            {note.title}
                          </option>
                        ))
                      )}
                    </select>
                    <p className="text-xs text-slate-400">Choose a parsed document from your notebook library to study.</p>
                  </div>
                </div>

                <div className="flex gap-2 w-full sm:w-auto justify-end">
                  <button onClick={() => setActiveTab("upload")} className={buttonSecondary + " py-2 text-xs rounded-xl"}>
                    <Plus size={14} /> Upload Different Sheet
                  </button>
                </div>
              </div>
            </div>

            {/* ERROR CATCH SAFEGUARD FOR BLANK NOTE CASES */}
            {!selectedNote ? (
              <div className={`text-center py-16 border rounded-3xl max-w-xl mx-auto space-y-4 shadow-sm ${
                accessibility.highContrast ? "bg-[#111C33] border-[#1C2541]" : "bg-white border-slate-100"
              }`}>
                <AlertCircle size={48} className="mx-auto text-amber-500" />
                <h3 className={`text-xl font-bold ${accessibility.highContrast ? "text-white" : "text-slate-900"}`}>Please Upload a Lesson Note first</h3>
                <p className="text-slate-500 text-sm">
                  Go to the "Upload Notes" tab, drop your handwritings sheet photo, then return here to test flashcards.
                </p>
                <button onClick={() => setActiveTab("upload")} className={buttonPrimary}>
                  Upload My Sheet Now
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                
                {/* LEFT LOBE: DIGITIZED CORRECTED NOTE & SPEECH ASSISTANT PLUG (SPAN-5) */}
                <div className="lg:col-span-5 space-y-6">
                  
                  {/* BEAUTIFUL GRADIENT DEEP AUDIO ASSISTANT BOX */}
                  <div className={`transition-all rounded-3xl p-6 shadow-xl border ${
                    accessibility.highContrast
                      ? "bg-[#111C33] border-[#1C2541] text-white"
                      : "bg-[#0A1024] text-white border-sky-950"
                  }`}>
                    <div className={`flex items-center justify-between mb-4 border-b pb-3 ${
                      accessibility.highContrast ? "border-[#1C2541]" : "border-slate-800/80"
                    }`}>
                      <span className={`text-xs font-bold uppercase tracking-wider ${accessibility.highContrast ? "text-sky-305" : "text-sky-200"}`}>Study Assistant Player</span>
                      <span className="text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                        Voice Player
                      </span>
                    </div>

                    <h3 className="text-xl font-black mb-4 tracking-tight text-white">{selectedNote.title}</h3>

                    {/* VIBRANT AUDIO ASSISTANT PANEL */}
                    <div className="mb-4 bg-white/5 border border-white/10 rounded-2xl p-4 space-y-4">
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-bold flex items-center gap-1.5 ${accessibility.highContrast ? "text-sky-300" : "text-sky-200"}`}>
                          <span className="animate-pulse w-2.5 h-2.5 bg-emerald-400 rounded-full"></span>
                          Reads Aloud Voice
                        </span>
                        
                        {isSpeaking && (
                          <span className="text-[10px] uppercase font-mono text-emerald-400 font-black animate-pulse">
                            Now Reading
                          </span>
                        )}
                      </div>

                      {/* VOICE ACCENTS & SPEED MODULATION SLIDER BAR */}
                      <div className="grid grid-cols-1 gap-3.5 text-xs">
                        <div>
                          <label htmlFor="voiceSelect" className={`text-[10px] font-bold block mb-1 ${accessibility.highContrast ? "text-sky-300" : "text-sky-200"}`}>Voice Accent:</label>
                          <select
                            id="voiceSelect"
                            value={selectedVoice?.name || ""}
                            onChange={(e) => {
                              const found = availableVoices.find(v => v.name === e.target.value);
                              if (found) setSelectedVoice(found);
                            }}
                            className="w-full bg-[#1E293B] border border-white/10 p-2.5 rounded-xl font-medium text-white text-[11px] outline-none focus:ring-1 focus:ring-sky-500"
                          >
                            {availableVoices.length === 0 ? (
                              <option>(System voices loading)</option>
                            ) : (
                              availableVoices.map(v => (
                                <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
                              ))
                            )}
                          </select>
                        </div>

                        <div>
                          <label htmlFor="playbackSpeed" className={`text-[10px] font-bold block mb-1 ${accessibility.highContrast ? "text-sky-305" : "text-sky-200"}`}>
                            Reading Speed: <strong className="text-amber-300">{speechRate}x</strong>
                          </label>
                          <input
                            id="playbackSpeed"
                            type="range"
                            min="0.5"
                            max="2.0"
                            step="0.1"
                            value={speechRate}
                            onChange={(e) => setSpeechRate(parseFloat(e.target.value))}
                            className="w-full h-1.5 bg-[#0E172B] rounded-lg cursor-pointer accent-sky-500"
                          />
                        </div>
                      </div>

                      {/* SPEAK CONTROL KEY BUTTONS */}
                      <div className="flex gap-2">
                        {!isSpeaking ? (
                          <button
                            onClick={() => speakActiveNoteText(selectedNote.extractedText)}
                            className="flex-1 py-2.5 px-4 bg-white text-slate-900 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-100 active:scale-95 transition-all outline-none focus:ring-2 focus:ring-sky-500 shadow-md"
                          >
                            <Play size={14} /> Speak All Notes
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={togglePauseResumeTTS}
                              className="flex-1 py-2.5 px-4 bg-[#0ea5e9] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-sky-650 active:scale-95 transition-all outline-none focus:ring-2 focus:ring-sky-455 shadow-md"
                            >
                              {isSpeechPaused ? <Play size={14} /> : <Pause size={14} />}
                              {isSpeechPaused ? "Resume Speak" : "Pause Audio"}
                            </button>
                            <button
                              onClick={stopActiveTTS}
                              className="py-2.5 px-4 bg-red-650 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-red-750 active:scale-95 transition-all outline-none focus:ring-2 focus:ring-[#0ea5e9] animate-pulse shadow-md"
                            >
                              <VolumeX size={14} /> Stop
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* THE EXTRACTED WRITING BODY (Scrollable Box) */}
                    <div className="p-4 bg-[#1E293B] border border-white/5 rounded-2xl max-h-[350px] overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-slate-200 focus:ring-2 focus:ring-sky-500">
                      {isSpeaking ? (
                        <p>{renderHighlightedTextSegment(selectedNote.extractedText)}</p>
                      ) : (
                        <p>{selectedNote.extractedText}</p>
                      )}
                    </div>
                  </div>

                </div>

                {/* RIGHT LOBE: AI GENERATED STUDY TOOLS - TABS MATRIX (SPAN-7) */}
                <div className="lg:col-span-7 space-y-6">
                  
                  {/* CENTRAL CONTAINER FOR SWITCHABLE GENERATED AIDS */}
                  <div className={`rounded-3xl border p-6 flex flex-col shadow-sm ${
                    accessibility.highContrast ? "bg-[#111C33] border-[#1C2541] text-slate-100" : "bg-white border-slate-100 text-slate-800"
                  }`}>
                     <div className={`flex items-center justify-between border-b pb-3 mb-4 ${
                       accessibility.highContrast ? "border-[#1C2541]" : "border-[#F1F5F9]"
                     }`}>
                      <h4 className={`font-extrabold text-sm flex items-center gap-1.5 uppercase tracking-wider ${
                        accessibility.highContrast ? "text-white" : "text-sky-950"
                      }`}>
                        <Sparkles size={16} className="text-sky-500 animate-pulse" /> Review Tools
                      </h4>
                    </div>

                    {/* SELECT TYPE TAB BUTTONS SECTION */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
                      {[
                        { id: "summary", label: "Summary" },
                        { id: "flashcards", label: "Flashcards" },
                        { id: "quiz", label: "Quiz" },
                        { id: "explanation", label: "Simple Explanation" }
                      ].map((item) => (
                        <button
                          key={item.id}
                          onClick={() => {
                            const note = notes.find(n => n.id === selectedNote.id);
                            if (note) {
                              const valueExists = (item.id === "summary" && note.summary) ||
                                                (item.id === "flashcards" && note.flashcards) ||
                                                (item.id === "quiz" && note.quiz) ||
                                                (item.id === "explanation" && note.simplifiedExplanation);
                              if (!valueExists) {
                                generateStudyMaterial(item.id as any);
                              }
                            }
                          }}
                          className={`py-2.5 px-2 text-center rounded-xl text-[11px] font-bold border transition-all ${
                            (item.id === "summary" && selectedNote.summary) ||
                            (item.id === "flashcards" && selectedNote.flashcards) ||
                            (item.id === "quiz" && selectedNote.quiz) ||
                            (item.id === "explanation" && selectedNote.simplifiedExplanation)
                              ? accessibility.highContrast
                                ? "bg-black border-sky-400 text-sky-400 border-2"
                                : "bg-sky-50 border-sky-200 text-sky-800"
                              : accessibility.highContrast
                              ? "border-slate-800 text-slate-400 hover:bg-[#1C2541]/50"
                              : "border-slate-200 text-slate-500 hover:bg-slate-50"
                          } outline-none focus:ring-2 focus:ring-sky-500`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    {/* INNER RENDER PANEL based on what is active & exists */}
                    
                    {/* CASE A: AI SUMMARY */}
                    {selectedNote.summary ? (
                      <div className="space-y-4 animated-view">
                        <div className={`flex justify-between items-center p-2.5 rounded-xl border ${
                          accessibility.highContrast ? "bg-[#0E172B]/70 border-[#1C2541]" : "bg-slate-50 border-slate-100"
                        }`}>
                          <span className={`text-xs font-bold ${accessibility.highContrast ? "text-slate-100" : "text-slate-700"}`}>Summary</span>
                          <button
                            onClick={() => speakActiveNoteText(selectedNote.summary || "")}
                            className={`text-xs font-bold inline-flex items-center gap-1 ${
                              accessibility.highContrast ? "text-sky-350" : "text-sky-600 hover:text-sky-700"
                            } hover:underline`}
                          >
                            <Volume2 size={12} /> Read Aloud
                          </button>
                        </div>
                        <div className={`prose text-sm max-h-[380px] overflow-y-auto pr-2 leading-relaxed whitespace-pre-wrap select-text ${
                          accessibility.highContrast ? "prose-invert text-slate-200" : "prose-slate text-slate-700"
                        }`}>
                          {cleanTextDisplay(selectedNote.summary)}
                        </div>
                      </div>
                    ) : null}

                    {/* CASE B: FLASHCARDS Pile */}
                    {selectedNote.flashcards && selectedNote.flashcards.length > 0 ? (
                      <div className="space-y-6 animated-view">
                        <div className={`flex justify-between items-center p-2.5 rounded-xl border ${
                          accessibility.highContrast ? "bg-[#0E172B]/70 border-[#1C2541]" : "bg-slate-50 border-slate-100"
                        }`}>
                          <span className={`text-xs font-bold ${accessibility.highContrast ? "text-slate-100" : "text-slate-700"}`}>Flashcards ({selectedNote.flashcards.length})</span>
                          <span className={`text-xs font-bold ${accessibility.highContrast ? "text-sky-400" : "text-sky-600"}`}>Click card to flip</span>
                        </div>

                        {/* HORIZONTAL DECK SCROLL */}
                        <div className="space-y-4 max-h-[380px] overflow-y-auto pr-2">
                          {selectedNote.flashcards.map((card, idx) => (
                            <div key={idx} className={`border rounded-2xl p-4 ${
                              accessibility.highContrast ? "border-[#1C2541] bg-[#0E172B]/30" : "border-slate-200/80 bg-slate-50/40"
                            }`}>
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-[10px] text-slate-400 font-bold uppercase">Card {idx + 1} of {selectedNote.flashcards?.length}</span>
                                <span className={`text-[10px] font-black px-2.5 py-1 rounded-lg ${
                                  card.status === "mastered" ? "bg-green-100/50 text-green-300 border border-green-500/20" : "bg-amber-100/50 text-amber-300 border border-amber-500/20"
                                }`}>
                                  {card.status === "mastered" ? "Mastered" : "Needs Review"}
                                </span>
                              </div>

                              {/* CLICK TO FLIP DISPLAY VIEW */}
                              <div
                                onClick={() => handleToggleFlip(idx)}
                                className={`p-6 rounded-xl text-center cursor-pointer transition-all border min-h-[110px] flex flex-col justify-center items-center select-none ${
                                  flippedCardIndices[idx]
                                    ? accessibility.highContrast 
                                      ? "bg-amber-950/20 border-amber-500/40 text-amber-200 shadow-sm" 
                                      : "bg-amber-50 border-amber-300 text-amber-900 shadow-sm"
                                    : accessibility.highContrast
                                      ? "bg-black/40 border-[#1E293B] hover:border-slate-700 text-slate-200 shadow-xs"
                                      : "bg-white border-slate-200 shadow-xs hover:border-slate-300"
                                }`}
                              >
                                {flippedCardIndices[idx] ? (
                                  <div className="space-y-1">
                                    <div className="text-[9px] uppercase tracking-wider text-amber-550 font-bold">Explanation Key</div>
                                    <p className="text-sm font-bold leading-relaxed">{card.answer}</p>
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="text-[9px] uppercase tracking-wider text-slate-400">Concept Quest</div>
                                    <p className={`text-sm font-extrabold leading-relaxed ${accessibility.highContrast ? "text-white" : "text-sky-950"}`}>{card.question}</p>
                                  </div>
                                )}
                              </div>

                              {/* MARK PILING STATUS BUTTONS */}
                              <div className="flex gap-2 mt-3 text-xs">
                                <button
                                  onClick={() => handleUpdateFlashcardStatus(selectedNote.id, idx, "mastered")}
                                  className="flex-1 py-2 border border-green-200 bg-green-50 text-green-800 rounded-xl font-bold text-center hover:bg-green-100/80 active:scale-95 transition-all flex items-center justify-center gap-1 shadow-xs"
                                >
                                  <Check size={12} /> Mastered Got It
                                </button>
                                <button
                                  onClick={() => handleUpdateFlashcardStatus(selectedNote.id, idx, "review")}
                                  className="flex-1 py-2 border border-amber-200 bg-amber-50 text-amber-800 rounded-xl font-bold text-center hover:bg-amber-100/80 active:scale-95 transition-all flex items-center justify-center gap-1 shadow-xs"
                                >
                                  <RotateCcw size={12} /> Practice Again
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* CASE C: DIAGNOSTIC QUIZ PLAYER */}
                    {selectedNote.quiz && selectedNote.quiz.length > 0 ? (
                      <div className="space-y-6 animated-view">
                        <div className={`flex justify-between items-center p-2.5 rounded-xl border ${
                          accessibility.highContrast ? "bg-[#0E172B]/70 border-[#1C2541]" : "bg-slate-50 border-slate-100"
                        }`}>
                          <span className={`text-xs font-bold ${accessibility.highContrast ? "text-slate-100" : "text-slate-700"}`}>Diagnostic MCQ Assessment</span>
                          <span className="text-xs text-slate-400 font-bold">Answer all questions to grade</span>
                        </div>

                        <div className="space-y-5 max-h-[380px] overflow-y-auto pr-2">
                          {(activeQuizQuestions.length > 0 ? activeQuizQuestions : selectedNote.quiz).map((q, qIdx) => (
                            <div key={qIdx} className={`border p-4 rounded-xl ${
                              accessibility.highContrast ? "border-[#1C2541] bg-[#0E172B]/30" : "border-slate-100 bg-slate-50/50"
                            }`}>
                              <h5 className={`font-extrabold text-sm mb-3 leading-relaxed ${accessibility.highContrast ? "text-white" : "text-sky-950"}`}>
                                {qIdx + 1}. {q.question}
                              </h5>
                              
                              <div className="space-y-2">
                                {q.options.map((opt, oIdx) => (
                                  <div
                                    key={oIdx}
                                    onClick={() => handleSelectQuizAnswer(qIdx, opt)}
                                    className={`p-3 rounded-xl text-xs cursor-pointer border transition-all flex items-center justify-between ${
                                      q.selectedAnswer === opt
                                        ? accessibility.highContrast
                                          ? "border-sky-400 bg-sky-950/30 text-white"
                                          : "border-sky-500 bg-sky-50"
                                        : accessibility.highContrast
                                        ? "border-slate-800 bg-black/40 hover:bg-slate-900/50 text-slate-300"
                                        : "border-slate-200 bg-white hover:bg-slate-50/80"
                                    }`}
                                  >
                                    <span className={`font-medium ${accessibility.highContrast ? "text-slate-200" : "text-slate-850"}`}>{opt}</span>
                                    {q.selectedAnswer === opt && (
                                      <Check size={14} className="text-sky-500 shrink-0" />
                                    )}
                                  </div>
                                ))}
                              </div>

                              {/* RESULTS VALIDATION FOOTER */}
                              {quizScoreSubmitted && q.isCorrect !== undefined && (
                                <div className={`mt-3 p-3 text-xs rounded-xl border ${
                                  q.isCorrect 
                                    ? "bg-green-50 border-green-200 text-green-800" 
                                    : "bg-red-50 border-red-200 text-red-800"
                                }`}>
                                  <strong>{q.isCorrect ? "Correct answer!" : "Incorrect!"} Correct Option: </strong> 
                                  {q.correctAnswer}
                                  <p className="mt-1 opacity-90 text-[11px] font-serif leading-relaxed">{q.explanation}</p>
                                </div>
                              )}
                            </div>
                          ))}

                          {/* ACTION SUBMIT KEYS ON PLAYER FOOTER */}
                          {!quizScoreSubmitted ? (
                            <button
                              onClick={handleSubmitQuizAnswers}
                              className={buttonPrimary + " w-full py-2.5 text-xs rounded-xl"}
                            >
                              Grade My Quiz Attempt
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                if (selectedNote.quiz) {
                                  setActiveQuizQuestions(selectedNote.quiz.map(q => ({ ...q, selectedAnswer: undefined, isCorrect: undefined })));
                                  setQuizScoreSubmitted(false);
                                  addLog("Reset MCQ Quiz", "Cleared diagnostic state");
                                  triggerToast("Quiz cleared! Ready for trial 2.");
                                }
                              }}
                              className={buttonSecondary + " w-full py-2.5 text-xs rounded-xl"}
                            >
                              Restart Practice Quiz Arena
                            </button>
                          )}
                        </div>
                      </div>
                    ) : null}

                    {/* CASE D: PLAIN LANGUAGE ACCESS EXPLAINER */}
                    {selectedNote.simplifiedExplanation ? (
                      <div className="space-y-4 animated-view">
                        <div className={`flex justify-between items-center p-2.5 rounded-xl border ${
                          accessibility.highContrast ? "bg-[#0E172B]/70 border-[#1C2541]" : "bg-slate-50 border-slate-100"
                        }`}>
                          <span className={`text-xs font-bold ${accessibility.highContrast ? "text-slate-100" : "text-slate-700"}`}>Plain-Language Explainer (For Dyslexia / ADHD)</span>
                          <button
                            onClick={() => speakActiveNoteText(selectedNote.simplifiedExplanation || "")}
                            className={`text-xs font-bold inline-flex items-center gap-1 ${
                              accessibility.highContrast ? "text-sky-350" : "text-sky-655 hover:text-sky-700"
                            } hover:underline`}
                          >
                            <Volume2 size={12} /> Read Translation Aloud
                          </button>
                        </div>
                        <div className={`prose text-justify text-sm max-h-[380px] overflow-y-auto pr-2 whitespace-pre-wrap font-serif tracking-wide leading-relaxed p-1 ${
                          accessibility.highContrast ? "prose-invert text-slate-300" : "prose-sky text-slate-700"
                        }`}>
                          {cleanTextDisplay(selectedNote.simplifiedExplanation)}
                        </div>
                      </div>
                    ) : null}

                    {/* FALLBACK: RENDER NO STATE PLACEHOLDER GATES */}
                    {!selectedNote.summary && !selectedNote.flashcards && !selectedNote.quiz && !selectedNote.simplifiedExplanation && (
                      <div className="text-center py-16">
                        {isGeneratingMaterial ? (
                          <div className="space-y-3 flex flex-col items-center">
                            <Loader2 className="animate-spin text-sky-505" size={32} />
                            <p className="text-sm font-semibold text-slate-400">Gemini model compiling your {isGeneratingMaterial}...</p>
                            <p className="text-xs text-slate-400">Reconstructing syntax, validating facts, parsing output tokens...</p>
                          </div>
                        ) : (
                          <div className="space-y-4 max-w-sm mx-auto">
                            <HelpCircle size={36} className="mx-auto text-sky-300" />
                            <h5 className={`font-extrabold text-sm ${accessibility.highContrast ? "text-white" : "text-sky-950"}`}>No materials generated yet</h5>
                            <p className="text-xs text-slate-400 leading-relaxed">Select one of the study-aid tabs above. Our local Gemini model will process your handwriting transcription instantly.</p>
                          </div>
                        )}
                      </div>
                    )}

                  </div>

                </div>

              </div>
            )}

          </div>
        )}

        {/* VIEW 4: TIMED STUDY ALARMS REMINDER CENTER */}
        {activeTab === "reminders" && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 animated-view">
            
            {/* LOBE 1: REMINDER INPUT FORM GATES (SPAN-5) */}
            <div className="md:col-span-5 space-y-6">
              
              {/* GMAIL INTEGRATION STATUS SETTINGS OVERVIEW */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xl">📨</span>
                  <h3 className={`text-sm font-extrabold ${accessibility.highContrast ? "text-white" : "text-sky-950"}`}>
                    Gmail Dispatch Center
                  </h3>
                </div>
                
                {gmailAccessToken ? (
                  <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-100 flex items-start gap-2.5">
                    <span className="text-emerald-600 font-extrabold text-sm shrink-0">✓</span>
                    <div className="space-y-1">
                      <p className="text-xs text-emerald-850 font-bold">Gmail Reminders Enabled</p>
                      <p className="text-[10px] text-emerald-700 leading-normal">
                        Ready to instantly dispatch automated revision alerts to <strong className="font-extrabold">{currentUser?.email || "associated address"}</strong> when scheduled times arrive!
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 space-y-3.5">
                    <div className="flex items-start gap-2.5">
                      <span className="text-amber-500 font-extrabold text-sm shrink-0">⚠️</span>
                      <div className="space-y-1">
                        <p className="text-xs text-amber-800 font-bold">Active Authorization Required</p>
                        <p className="text-[10px] text-amber-700 leading-normal">
                          Gmail reminders require OAuth verification. Tap below to link your Gmail account session for real-time dispatching.
                        </p>
                      </div>
                    </div>
                    
                    <button
                      type="button"
                      onClick={handleAuthorizeGmailOnly}
                      className="w-full py-2 px-4 rounded-xl text-xs bg-amber-500 hover:bg-amber-600 text-white font-extrabold transition-all"
                    >
                      Authorize Gmail Reminders
                    </button>
                  </div>
                )}
                
                {lastEmailSendError && (
                  <div className="mt-2.5 p-3 text-[10px] font-bold bg-rose-50 text-rose-600 rounded-xl border border-rose-100">
                    Last dispatch attempt failed: {lastEmailSendError}
                  </div>
                )}
              </div>
              
              <div className={cardClass}>
                <h3 className={`text-lg font-extrabold mb-4 ${accessibility.highContrast ? "text-white" : "text-sky-950"}`}>Set Revision Alarm</h3>
                
                <form onSubmit={handleAddReminder} className="space-y-4">
                  <div>
                    <label htmlFor="reminderTitle" className="text-xs text-slate-500 font-bold block mb-1">Reminder Title:</label>
                    <input
                      id="reminderTitle"
                      type="text"
                      className={inputClass}
                      placeholder="e.g. History revision flashcards quiz"
                      value={newReminderTitle}
                      onChange={(e) => setNewReminderTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="reminderTime" className="text-xs text-slate-500 font-bold block mb-1">Time:</label>
                    <div className="flex gap-2 items-center">
                      <input
                        id="reminderTime"
                        type="time"
                        className={inputClass + " flex-1"}
                        value={newReminderTime}
                        onChange={(e) => setNewReminderTime(e.target.value)}
                        required
                      />
                      <div className="flex bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setReminderAMPM("AM")}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                            parseInt(newReminderTime.split(":")[0] || "0", 10) < 12
                              ? "bg-sky-500 text-white shadow-xs"
                              : "text-slate-500 hover:bg-slate-200"
                          }`}
                        >
                          AM
                        </button>
                        <button
                          type="button"
                          onClick={() => setReminderAMPM("PM")}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                            parseInt(newReminderTime.split(":")[0] || "0", 10) >= 12
                              ? "bg-sky-500 text-white shadow-xs"
                              : "text-slate-500 hover:bg-slate-200"
                          }`}
                        >
                          PM
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400 font-medium mt-1">
                      Runs at: <strong className="text-sky-600 font-extrabold">{formatTo12Hour(newReminderTime)}</strong> (24h style: {newReminderTime})
                    </p>
                  </div>

                  <div>
                    <span className="text-xs text-slate-500 font-bold block mb-1">Reoccurring Days:</span>
                    <div className="flex gap-1 flex-wrap">
                      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => {
                        const isChecked = newReminderDays.includes(day);
                        return (
                          <button
                            type="button"
                            key={day}
                            onClick={() => handleToggleDay(day)}
                            className={`px-3 py-1.5 rounded-xl text-[10px] font-bold border transition-all ${
                              isChecked
                                ? accessibility.highContrast
                                  ? "bg-sky-400 text-black border-2 border-white"
                                  : "bg-sky-50 text-sky-800 border-sky-300 font-black"
                                : "border-slate-200 text-slate-500 hover:bg-slate-100 bg-white shadow-xs"
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-slate-500 font-bold block mb-1">Notification Type:</span>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {[
                        { id: "in-app", label: "In App (Sound Beep)" },
                        { id: "email", label: "Email study link" }
                      ].map((type_item) => (
                        <button
                          type="button"
                          key={type_item.id}
                          onClick={() => setNewReminderType(type_item.id as any)}
                          className={`p-2.5 rounded-xl border text-center font-bold transition-all ${
                            newReminderType === type_item.id
                              ? accessibility.highContrast
                                ? "border-sky-450 bg-black text-sky-400 border-2"
                                : "border-sky-500 bg-sky-50 text-sky-700"
                              : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                          }`}
                        >
                          {type_item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className={buttonPrimary + " w-full font-bold mt-2"}
                  >
                    Set Active Alarm <Clock size={16} />
                  </button>
                </form>

              </div>

            </div>

            {/* LOBE 2: LIST AND TEST TRIGGER ENGINE (SPAN-7) */}
            <div className="md:col-span-7 space-y-6">
              
              <div className={cardClass}>
                <div className="flex justify-between items-center mb-6">
                  <div>
                    <h3 className={`text-lg font-extrabold ${accessibility.highContrast ? "text-white" : "text-sky-950"}`}>Active Revision Alarms ({reminders.length})</h3>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">Triggers automatically when the clock matches your designated study time.</p>
                  </div>
                </div>

                <div className="space-y-4 max-h-[450px] overflow-y-auto pr-2">
                  {reminders.length === 0 ? (
                    <div className="text-center py-16 border border-dashed border-slate-300 rounded-3xl bg-slate-50/50 flex flex-col justify-center items-center">
                      <p className="text-slate-500 text-sm font-medium">No revision alarms set yet.</p>
                    </div>
                  ) : (
                    reminders.map((rem) => (
                      <div
                        key={rem.id}
                        className={`p-5 border rounded-2xl transition-all ${
                          rem.active 
                            ? "bg-white border-slate-200 shadow-sm" 
                            : "bg-slate-50/50 border-slate-100 opacity-60"
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <h4 className={`font-bold text-sm text-slate-800 ${!rem.active ? "line-through text-slate-400" : ""}`}>
                                {rem.title}
                              </h4>
                              <span className="text-[9px] bg-sky-100 text-sky-800 px-2 py-0.5 rounded-lg font-bold uppercase tracking-wider">
                                {rem.type}
                              </span>
                            </div>
                            
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <Clock size={12} className="text-sky-500 font-bold" />
                              <strong className={`font-extrabold text-sm font-mono-accessible ${accessibility.highContrast ? "text-sky-450" : "text-sky-950"}`}>{formatTo12Hour(rem.time)}</strong>
                              <span>•</span>
                              <span className="font-medium text-slate-400">[{rem.days.join(", ")}]</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {/* ACTIVE IN-APP ALARM STATUS SWITCH */}
                            <button
                              onClick={() => handleToggleReminderActive(rem.id)}
                              className={`px-3 py-1.5 text-xs rounded-xl font-bold border transition-all ${
                                rem.active
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                  : "bg-slate-100 border-slate-200 text-slate-500"
                              }`}
                            >
                              {rem.active ? "Active" : "Disabled"}
                            </button>

                            {/* DELETE BUTTON */}
                            <button
                              onClick={() => handleDeleteReminder(rem.id)}
                              className="p-1 px-2 border border-slate-200 rounded-xl hover:border-red-400 hover:text-red-500 hover:bg-red-50/20 text-slate-400 transition-colors"
                              title="Delete study reminder entry"
                            >
                              <Trash size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>

          </div>
        )}

      </main>

      {/* FULL-SCREEN LOUD ALARM RINGING OVERLAY MODAL */}
      {activeRingingAlarm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-950/80 backdrop-blur-md">
          <div 
            className={`w-full max-w-md p-8 rounded-3xl shadow-2xl border text-center relative ${
              accessibility.highContrast 
                ? "bg-black border-4 border-white text-white" 
                : "bg-white border-sky-100 text-slate-800"
            }`}
          >
            <div className="w-20 h-20 mx-auto bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mb-6">
              <span className="text-4xl animate-bounce">🔔</span>
            </div>
            
            <h2 className="text-2xl font-extrabold tracking-tight mb-2">
              ⏰ Revision Alarm Active!
            </h2>
            
            <p className="text-xs text-slate-400 uppercase font-bold tracking-widest mb-6">
              Scheduled Time: {activeRingingAlarm.time}
            </p>

            <div className={`p-5 rounded-2xl mb-6 text-left ${
              accessibility.highContrast ? "bg-slate-900 border-2 border-white" : "bg-sky-50/50 border border-sky-100"
            }`}>
              <span className="text-[10px] uppercase font-bold tracking-wider text-sky-500">Scheduled Title</span>
              <h3 className="font-extrabold text-base text-slate-800 mt-1">
                {activeRingingAlarm.title}
              </h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                "Small consistencies build major breakthroughs. Take 10 minutes to review your materials now!"
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <button
                onClick={() => {
                  stopAlarmSound();
                  setActiveRingingAlarm(null);
                  triggerToast("Study alarm dismissed. Keep making progress!", "success");
                  addLog("Alarm Dismissed", `Completed study trigger for: "${activeRingingAlarm.title}"`);
                }}
                className="w-full py-4 bg-sky-500 hover:bg-sky-600 text-white font-extrabold rounded-2xl shadow-lg transition-all transform active:scale-95 text-sm"
              >
                Dismiss & Start Studying 🚀
              </button>
              
              <button
                onClick={() => {
                  stopAlarmSound();
                  const targetRem = activeRingingAlarm;
                  setActiveRingingAlarm(null);
                  triggerToast("Snoozed alarm for 5 minutes.", "info");
                  addLog("Alarm Snoozed", `Snoozed: "${targetRem.title}"`);
                  
                  // Set safe snooze timer for 5 mins (300,000ms)
                  setTimeout(() => {
                    setActiveRingingAlarm(targetRem);
                    startAlarmSound();
                    triggerToast(`⏰ SNOOZED ALARM RINGING: "${targetRem.title}"`, "alert");
                  }, 300000);
                }}
                className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl transition-all active:scale-95 text-xs"
              >
                Snooze Alarm (5 min) 😴
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==========================================
          ACCESSIBLE SITE INFO FOOTER
          ========================================== */}
      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800 py-12 mt-16 text-xs text-center rounded-t-[2.5rem]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
          <p className="font-mono tracking-wider text-sky-450 uppercase font-bold text-[10px]">
            Powered by Google Gemini 3.5 AI & Web Speech API Interfaces
          </p>
          <p className="max-w-xl mx-auto leading-relaxed text-slate-400/80">
            This platform facilitates independent study for students with dyslexia, low contrast sight issues, or alternative speech reading patterns. Local client notes remain saved inside browser storage for high privacy and continuous offline practice.
          </p>
          <div className="text-slate-500 font-medium">
            © 2026 Lumina AI • Built with Premium Google Cloud Engineering
          </div>
        </div>
      </footer>

    </div>
  );
}
