export interface Note {
  id: string;
  userId?: string;
  title: string;
  originalImage?: string; // Base64 data URI
  extractedText: string;
  createdAt: string;
  summary?: string;
  simplifiedExplanation?: string;
  flashcards?: Flashcard[];
  quiz?: QuizQuestion[];
}

export interface Flashcard {
  question: string;
  answer: string;
  status?: "unseen" | "mastered" | "review";
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  selectedAnswer?: string;
  isCorrect?: boolean;
}

export interface Reminder {
  id: string;
  userId?: string;
  title: string;
  time: string; // "HH:MM"
  days: string[]; // ["Mon", "Wed", "Fri"]
  type: "in-app" | "email";
  active: boolean;
}

export interface AccessibilityConfigs {
  highContrast: boolean;
  fontSizeMultiplier: number; // 1 (100%), 1.15 (115%), 1.3 (130%), 1.5 (150%)
  screenReaderInteractive: boolean; // High-visibility border highlights
}

export interface ActivityLog {
  id: string;
  userId?: string;
  action: string;
  details: string;
  timestamp: string;
}

export interface LearningStats {
  totalNotes: number;
  totalStudyHours: number;
  flashcardsMastered: number;
  quizzesTaken: number;
  streakDays: number;
  recentActivity: ActivityLog[];
}
