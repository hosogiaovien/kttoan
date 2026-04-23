import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// =========================================================================
// HƯỚNG DẪN CẤU HÌNH FIREBASE:
// 1. Truy cập https://console.firebase.google.com/
// 2. Tạo một project mới.
// 3. Trong Project Overview, chọn icon Web (</>) để thêm ứng dụng web.
// 4. Copy nội dung object 'firebaseConfig' và dán vào bên dưới.
// 5. Vào Firestore Database -> Create Database -> Start in Test Mode (cho phép đọc/ghi).
// 6. Vào Authentication -> Sign-in method -> Bật Email/Password.
// =========================================================================

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAdWlz3fIRSlRZraXEk7-60YqIkg6V90Rs",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "ts10-88222.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "ts10-88222",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "ts10-88222.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "398748796464",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:398748796464:web:4918856807d86afdbe8ff5",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-2HY79GJZ9L"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);