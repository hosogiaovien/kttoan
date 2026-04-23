
# MathMaster Quiz App

## Deploy to Vercel

1. **GitHub Setup:**
   - Create a new repository on GitHub.
   - Push all these files to the repository.
   - **IMPORTANT:** Do NOT commit a `.env` file containing your real passwords.

2. **Vercel Setup:**
   - Go to [Vercel](https://vercel.com) and sign up/login.
   - Click "Add New..." -> "Project".
   - Select your GitHub repository.

3. **Build Configuration:**
   - Framework Preset: **Create React App** (Vercel usually detects this automatically).
   - Build Command: `npm run build` (or `react-scripts build`).
   - Output Directory: `build` (or `dist` for Vite).
   - Install Command: `npm install`.

4. **Environment Variables (CRITICAL FOR SECURITY):**
   - In Vercel Project Settings -> **Environment Variables**.
   - Add the following key:
     - `ADMIN_PASSWORD`: Your desired admin password (e.g., `MySecretPass2024`).
   - If you don't set `ADMIN_PASSWORD`, it will default to `Ban@Long@123`.

5. **Access:**
   - Admin User: `adminQH`
   - Default Password: `Ban@Long@123`

## Firebase Rules (Important)

In your Firebase Console -> Firestore Database -> Rules, ensure you secure your data. 
Ideally, use rules like this to prevent unauthorized deletions:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    // Allow anyone to read quizzes marked as public
    match /quizzes/{quizId} {
      allow read: if true;
      // Only allow write if user is authenticated (Teacher/Admin)
      allow write: if request.auth != null; 
    }

    // Allow students to write their results
    match /quiz_results/{resultId} {
      allow read, write: if true; 
    }
    
    // Default fallback
    match /{document=**} {
      allow read, write: if true; // WARNING: Refine this for production!
    }
  }
}
```
