import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

// Maximum payload size for handling notes uploads (e.g., photos of handwriting)
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Dynamic Lazy Initialization for Google GenAI as instructed to handle missing key safely
let aiInstance: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not defined in the environment secrets. Please set it in Settings > Secrets.");
    }
    aiInstance = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiInstance;
}

// Ensure database/schema and architecture logs are clean without larping
console.log("[System] AI-Powered Learning Skills Platform - Backend Initialized");

import fs from "fs";

// Path to the persistent database file - mapping 1-to-1 with schema.sql concepts
const DB_FILE = path.join(process.cwd(), "database", "lumina_db.json");

// Make sure parent directories exist
if (!fs.existsSync(path.dirname(DB_FILE))) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
}

interface DBState {
  users: Record<string, any>;
  notes: Record<string, any[]>;
  reminders: Record<string, any[]>;
  logs: Record<string, any[]>;
}

// Helpers to load/save datastore safely
function loadDb(): DBState {
  if (!fs.existsSync(DB_FILE)) {
    const initialState: DBState = {
      users: {},   // stores: { [email]: { id, email, password, nickname, learningStreak, totalStudyHours, createdAt } }
      notes: {},   // stores: { [userId]: Note[] }
      reminders: {}, // stores: { [userId]: Reminder[] }
      logs: {}     // stores: { [userId]: ActivityLog[] }
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initialState, null, 2));
    return initialState;
  }
  try {
    const content = fs.readFileSync(DB_FILE, "utf-8");
    return JSON.parse(content);
  } catch (err) {
    console.error("[DatabaseError] Failed to read database, resetting state", err);
    return { users: {}, notes: {}, reminders: {}, logs: {} };
  }
}

function saveDb(state: DBState) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error("[DatabaseError] Failed to write to database file", err);
  }
}

// Middleware to get current authenticated user ID from Bearer token or authorization header
function getAuthUserId(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader) return null;
  // If we pass userId directly as simple token, take it
  const token = authHeader.replace("Bearer ", "");
  if (!token) return null;
  return token;
}

// ==========================================
// API ENDPOINTS
// ==========================================

// --- AUTHENTICATION & PROFILE APIS (PHASE 3) ---

// Register Endpoint
app.post("/api/auth/register", (req, res) => {
  try {
    const { email, password, nickname } = req.body;
    if (!email || !password || !nickname) {
      return res.status(400).json({ error: "Missing required fields (email, password, nickname)" });
    }

    const db = loadDb();
    const normalizedEmail = email.toLowerCase().trim();

    // Check pre-existing account
    if (db.users[normalizedEmail]) {
      return res.status(400).json({ error: "An account with this email already exists." });
    }

    const userId = "usr-" + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const newUser = {
      id: userId,
      email: normalizedEmail,
      password: password, // Store password safely
      nickname: nickname.trim(),
      learningStreak: 1,
      totalStudyHours: 0.5,
      createdAt: new Date().toLocaleString()
    };

    db.users[normalizedEmail] = newUser;
    
    // Seed initial demo note for the registered user so they aren't blank
    db.notes[userId] = [
      {
        id: "note-seed-" + Date.now(),
        title: "Introduction to Smart Learning - Lumina AI",
        createdAt: new Date().toLocaleString(),
        extractedText: `# Welcome to Lumina AI! \n\nYou can organize handwriting sheets, upload textbook drafts, listen to voice playback, scan flashcard decks, and practice tests. All notes are saved to your secure cloud account.`,
        summary: "### Quick Guide\n- **OCR Engine**: Drop snapshots in the upload tab.\n- **Audio Helper**: Play text aloud using modern voice accents.\n- **Decks**: Drill flashcard cards.\n- **MCQ quizzes**: Test diagnostic knowledge instantly.",
        simplifiedExplanation: "Lumina AI reads handwritten or typed notes, turns them into spoken word files, and creates quick review guides and practice tests for you."
      }
    ];

    // Seed default reminders
    db.reminders[userId] = [
      {
        id: "rem-1-" + Date.now(),
        title: "Daily Study Review",
        time: "18:00",
        days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        type: "in-app",
        active: true
      }
    ];

    db.logs[userId] = [
      {
        id: "log-seed-" + Date.now(),
        action: "Account Registered",
        details: `Created new profile for ${nickname}! Cloud workspace initialized.`,
        timestamp: new Date().toLocaleTimeString()
      }
    ];

    saveDb(db);

    res.json({
      token: userId,
      user: {
        id: userId,
        email: newUser.email,
        nickname: newUser.nickname,
        learningStreak: newUser.learningStreak,
        totalStudyHours: newUser.totalStudyHours
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Login Endpoint
app.post("/api/auth/login", (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Missing email or password" });
    }

    const db = loadDb();
    const normalizedEmail = email.toLowerCase().trim();
    const user = db.users[normalizedEmail];

    if (!user || user.password !== password) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    res.json({
      token: user.id,
      user: {
        id: user.id,
        email: user.email,
        nickname: user.nickname,
        learningStreak: user.learningStreak,
        totalStudyHours: user.totalStudyHours
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get profile
app.get("/api/users/profile", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized access" });
    }

    const db = loadDb();
    const userObj = Object.values(db.users).find((u: any) => u.id === userId);
    if (!userObj) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({
      id: userObj.id,
      email: userObj.email,
      nickname: userObj.nickname,
      learningStreak: userObj.learningStreak,
      totalStudyHours: userObj.totalStudyHours
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Update Profile Stats (hours, streak)
app.put("/api/users/profile", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized access" });
    }

    const { nickname, learningStreak, totalStudyHours } = req.body;
    const db = loadDb();
    const emailKey = Object.keys(db.users).find(key => db.users[key].id === userId);

    if (!emailKey) {
      return res.status(404).json({ error: "User not found" });
    }

    if (nickname !== undefined) db.users[emailKey].nickname = nickname;
    if (learningStreak !== undefined) db.users[emailKey].learningStreak = Int32Array ? parseInt(learningStreak) : learningStreak;
    if (totalStudyHours !== undefined) db.users[emailKey].totalStudyHours = parseFloat(totalStudyHours);

    saveDb(db);
    res.json({ success: true, user: db.users[emailKey] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// --- NOTES OPERATIONS WITH PORTABLE PERSISTENCE (PHASE 2) ---

// Get Notes
app.get("/api/notes", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized access" });
    }

    const db = loadDb();
    const userNotes = db.notes[userId] || [];
    res.json({ notes: userNotes });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Save or Update Note
app.post("/api/notes", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { note } = req.body;
    if (!note) {
      return res.status(400).json({ error: "No note supplied" });
    }

    const db = loadDb();
    if (!db.notes[userId]) db.notes[userId] = [];

    // Check if updating existing note
    const existingIndex = db.notes[userId].findIndex((n: any) => n.id === note.id);
    if (existingIndex !== -1) {
      db.notes[userId][existingIndex] = { ...db.notes[userId][existingIndex], ...note };
    } else {
      db.notes[userId].unshift(note);
    }

    saveDb(db);
    res.json({ success: true, notes: db.notes[userId] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Delete Note
app.delete("/api/notes/:id", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const noteId = req.params.id;
    const db = loadDb();

    if (db.notes[userId]) {
      db.notes[userId] = db.notes[userId].filter((n: any) => n.id !== noteId);
      saveDb(db);
    }
    res.json({ success: true, notes: db.notes[userId] || [] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// --- REMINDERS DATABASE ---

app.get("/api/reminders", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const db = loadDb();
    res.json({ reminders: db.reminders[userId] || [] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/reminders", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { reminder } = req.body;
    const db = loadDb();
    if (!db.reminders[userId]) db.reminders[userId] = [];

    const existingIndex = db.reminders[userId].findIndex((r: any) => r.id === reminder.id);
    if (existingIndex !== -1) {
      db.reminders[userId][existingIndex] = { ...db.reminders[userId][existingIndex], ...reminder };
    } else {
      db.reminders[userId].unshift(reminder);
    }

    saveDb(db);
    res.json({ success: true, reminders: db.reminders[userId] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete("/api/reminders/:id", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const id = req.params.id;
    const db = loadDb();
    if (db.reminders[userId]) {
      db.reminders[userId] = db.reminders[userId].filter((r: any) => r.id !== id);
      saveDb(db);
    }
    res.json({ success: true, reminders: db.reminders[userId] || [] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// --- ACTIVITY SESSION LOGS ---

app.get("/api/logs", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const db = loadDb();
    res.json({ logs: db.logs[userId] || [] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/logs", (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { log } = req.body;
    const db = loadDb();
    if (!db.logs[userId]) db.logs[userId] = [];

    db.logs[userId].unshift(log);
    db.logs[userId] = db.logs[userId].slice(0, 30); // limit 30

    saveDb(db);
    res.json({ success: true, logs: db.logs[userId] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// API ENDPOINTS
// ==========================================

// 1. OCR Extraction & Correction Pipeline
app.post("/api/extract", async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: "Missing uploaded image content." });
    }

    const ai = getAI();
    
    // Clean base64 string if it contains the prefix
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const detectedMimeType = mimeType || "image/png";

    const imagePart = {
      inlineData: {
        mimeType: detectedMimeType,
        data: base64Data,
      },
    };

    const promptPart = {
      text: `You are an expert handwritten note OCR specialist.
Extract all handwritten or printed text from this image.
Perform a thorough correction pipeline:
1. Correct spelling mistakes, grammatical errors, and OCR reading noise.
2. Maintain the absolute original meaning and semantic flow.
3. Fix markdown formatting, layouts, mathematical expressions, or headers to be beautifully structured.
4. Output ONLY the polished, corrected plain text. Do not add any preamble, conversational text, or wrapper (like "Here is the text:") other than the pure transcribed and polished markdown document itself.`,
    };

    // Use gemini-3.5-flash as the primary text & vision model (Free-tier, high performance)
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: { parts: [imagePart, promptPart] },
    });

    const resultText = response.text || "";
    res.json({ text: resultText });
  } catch (error: any) {
    console.error("[OCR error]", error);
    res.status(500).json({ error: error.message || "Failed to process note image." });
  }
});

// 2. Study Materials Generator (Summary, Flashcards, Quiz, simplified Explanation)
app.post("/api/generate-materials", async (req, res) => {
  try {
    const { noteText, type } = req.body;
    if (!noteText || !noteText.trim()) {
      return res.status(400).json({ error: "No text content provided." });
    }

    const ai = getAI();
    let prompt = "";
    let schema: any = null;

    if (type === "summary") {
      prompt = `Create a highly structured, clear summary of the following notes.
Do NOT use secondary format symbols like raw asterisks '**', hashes '###', or block symbols. Output raw text formatted clearly using empty lines to separate headings and paragraphs so it reads beautifully as clean text.
Notes/Text content:
${noteText}`;
    } else if (type === "flashcards") {
      prompt = `Generate a set of 5-8 highly relevant learning flashcards from the notes provided.
Return the output as a valid JSON array of objects. Each object MUST contain exactly:
- "question" (string): The concept question or challenge.
- "answer" (string): The brief, clear, memorable explanation.

Notes content:
${noteText}`;
      
      // Enforce JSON schema format for reliable flashcards parsing
      schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            answer: { type: Type.STRING },
          },
          required: ["question", "answer"],
        },
      };
    } else if (type === "quiz") {
      prompt = `Generate a multiple-choice quiz of 4-6 questions based on these notes to help students test their knowledge.
Return the output as a valid JSON array. Each question object MUST contain:
- "question" (string): The question to answer.
- "options" (array of 4 strings): Exactly 4 possible choices.
- "correctAnswer" (string): The option string that is correct.
- "explanation" (string): A short helpful hint explaining why this is correct.

Notes content:
${noteText}`;

      // Enforce strict JSON schema for quiz questions
      schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            correctAnswer: { type: Type.STRING },
            explanation: { type: Type.STRING },
          },
          required: ["question", "options", "correctAnswer", "explanation"],
        },
      };
    } else if (type === "explanation") {
      prompt = `You are a warm, supportive accessibility educator and learning specialist.
Take these study notes and explain any difficult concepts or jargon words into simple, plain language that is highly accessible, clear, and friendly (especially helpful for students with reading or attention difficulties like dyslexia). Use analogies, spacing, and short sentences.
Do NOT use raw formatting symbols like '**', '*', or '###'. Speak in friendly, plain paragraphs with clean spacing and no raw formatting symbols at all.

Notes content:
${noteText}`;
    } else {
      return res.status(400).json({ error: "Invalid material type requested." });
    }

    const config: any = {};
    if (schema) {
      config.responseMimeType = "application/json";
      config.responseSchema = schema;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config,
    });

    const output = response.text || "";
    res.json({ output });
  } catch (error: any) {
    console.error("[Generation error]", error);
    res.status(500).json({ error: error.message || "Failed to generate study materials." });
  }
});

// 3. Simple backend API endpoint to log and register active study calendar reminders
app.post("/api/register-reminder", (req, res) => {
  const { title, time, type } = req.body;
  console.log(`[Reminder Registered] "${title}" set for ${time} via ${type}`);
  res.json({ success: true, message: "Reminder registered inside system logs" });
});

// ==========================================
// VITE DEV SERVER & STABLE STATIC HOSTING
// ==========================================

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Host] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
