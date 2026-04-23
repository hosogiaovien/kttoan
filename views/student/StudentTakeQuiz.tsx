
import React, { useState, useEffect, useRef } from 'react';
import { Quiz, StudentAccount, Question, QuizResult } from '../../types';
import { MathRenderer } from '../../components/MathRenderer';
import { ChevronLeft, CheckCircle2, XCircle, Clock, Trophy, RotateCcw, Home, AlertTriangle, Shuffle, Eye, HelpCircle, History, ShieldAlert, Lock, Maximize } from 'lucide-react';
import { collection, addDoc, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';

interface StudentTakeQuizProps {
  quiz: Quiz;
  student?: StudentAccount | null; // Optional, if logged in
  onBack: () => void;
  reviewResult?: QuizResult | null; // NEW: Pass this to enable Review Mode
}

// Helper: Fisher-Yates Shuffle
function shuffleArray<T>(array: T[]): T[] {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export const StudentTakeQuiz: React.FC<StudentTakeQuizProps> = ({ quiz, student, onBack, reviewResult }) => {
  const [answers, setAnswers] = useState<Record<string, number>>({}); 
  const [feedback, setFeedback] = useState<Record<string, boolean>>({}); 
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [showResultModal, setShowResultModal] = useState(false); // Modal Kết quả
  
  // Modal Confirm Submit
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [unansweredList, setUnansweredList] = useState<number[]>([]);

  // SHUFFLE STATE
  const [questionsToRender, setQuestionsToRender] = useState<Question[]>([]);
  const [quizVariantCode, setQuizVariantCode] = useState<string>(''); // For UI display
  
  // STATS STATE FOR MODAL
  const [resultStats, setResultStats] = useState<{
      correct: number;
      wrong: number;
      skipped: number;
      score: number;
      duration: number;
      attemptNumber: number;
  } | null>(null);

  // ANTI-CHEAT STATE
  const [violationCount, setViolationCount] = useState(0);
  const [showCheatModal, setShowCheatModal] = useState(false);
  const [cheatMessage, setCheatMessage] = useState('');
  // NEW: State chặn màn hình nếu phát hiện Split Screen ngay từ đầu
  const [isScreenBlocked, setIsScreenBlocked] = useState(false);

  const violationRef = useRef(0); 
  const lastViolationTimeRef = useRef(0); // TIMESTAMP ĐỂ CHỐNG LẶP (DEBOUNCE)
  
  // RESIZE DETECTION (SPLIT SCREEN)
  const initialWindowSize = useRef({ width: 0, height: 0 });

  // TIMING
  const startTimeRef = useRef<number>(Date.now());

  const isReviewMode = !!reviewResult;

  // Timer State
  const [timeLeft, setTimeLeft] = useState<number | null>(
    quiz.timeLimit && quiz.timeLimit > 0 ? quiz.timeLimit * 60 : null
  );

  const maxScore = quiz.maxScore || 10;
  
  // Tính điểm "sống" cho chế độ Free hoặc Review
  const liveCorrectCount = Object.values(feedback).filter(Boolean).length;
  const liveScore = (liveCorrectCount / quiz.questions.length) * maxScore;

  // --- INITIALIZE ---
  useEffect(() => {
    // 1. Reset State
    setAnswers({});
    setFeedback({});
    setIsSubmitted(false);
    setShowSubmitConfirm(false);
    setShowResultModal(false);
    startTimeRef.current = Date.now(); // Reset start time on mount
    setResultStats(null);
    setViolationCount(0);
    violationRef.current = 0;
    lastViolationTimeRef.current = 0;
    setIsScreenBlocked(false);
    
    // Capture initial size
    initialWindowSize.current = { width: window.innerWidth, height: window.innerHeight };
    
    // --- REVIEW MODE LOGIC ---
    if (isReviewMode && reviewResult) {
        setIsSubmitted(true); // Always submitted in review
        setTimeLeft(null); // No timer in review

        // A. RECONSTRUCT QUESTIONS
        let finalQuestions: Question[] = [];

        if (reviewResult.questionSnapshot && reviewResult.questionSnapshot.length > 0) {
            finalQuestions = reviewResult.questionSnapshot;
        } else if (reviewResult.questionOrder && reviewResult.questionOrder.length > 0) {
            // Fallback for older data
            finalQuestions = reviewResult.questionOrder.map(qId => {
                const found = quiz.questions.find(q => q.id === qId);
                return found || quiz.questions[0]; 
            });
        } else {
            // Worst case fallback
            finalQuestions = quiz.questions; 
        }

        // B. INJECT ANSWERS & FEEDBACK
        setQuestionsToRender(finalQuestions);
        
        if (reviewResult.userAnswers) {
            setAnswers(reviewResult.userAnswers);
            
            // Re-calculate feedback for UI based on the *rendered* questions
            const newFeedback: Record<string, boolean> = {};
            finalQuestions.forEach(q => {
                const selected = reviewResult.userAnswers![q.id];
                if (selected !== undefined) {
                    newFeedback[q.id] = selected === q.correctIndex;
                }
            });
            setFeedback(newFeedback);
        }

        return; 
    }

    // --- NORMAL TAKE QUIZ LOGIC (SHUFFLE) ---
    if (quiz.shuffleQuestions) {
        // Generate Variant Code (Random 3 digit)
        const randomCode = Math.floor(Math.random() * 900) + 100;
        setQuizVariantCode(randomCode.toString());

        // Shuffle Questions Order
        const shuffledQuestions = shuffleArray(quiz.questions);

        // Shuffle Options within each question
        const fullyShuffled = shuffledQuestions.map((q: Question) => {
            const correctOptionText = q.options[q.correctIndex];
            const shuffledOptions = shuffleArray(q.options);
            const newCorrectIndex = shuffledOptions.indexOf(correctOptionText);
            return {
                ...q,
                options: shuffledOptions,
                correctIndex: newCorrectIndex
            };
        });

        setQuestionsToRender(fullyShuffled);
    } else {
        setQuestionsToRender(quiz.questions);
        setQuizVariantCode('');
    }
  }, [quiz, reviewResult]);

  // --- ANTI-CHEAT EVENT LISTENERS ---
  useEffect(() => {
    // Chỉ kích hoạt khi đang làm bài (có Student), chưa nộp, và không phải chế độ Review
    if (!student || isSubmitted || isReviewMode) return;

    // Hàm kiểm tra tỷ lệ màn hình để phát hiện Split Screen
    const checkSplitScreenState = () => {
        // Chỉ check trên mobile (màn nhỏ)
        if (window.innerWidth < 1024) {
            const screenHeight = window.screen.height;
            const viewportHeight = window.innerHeight;
            
            // Tính tỷ lệ hiển thị. 
            // Bình thường viewport chiếm > 85% màn hình (trừ thanh nav/status)
            // Khi chia đôi màn hình, viewport chỉ còn ~40-50%
            const ratio = viewportHeight / screenHeight;

            // Ngưỡng 0.70 (70%): Nếu vùng hiển thị nhỏ hơn 70% màn hình -> CHẶN
            if (ratio < 0.70) {
                setIsScreenBlocked(true);
            } else {
                setIsScreenBlocked(false);
            }
        } else {
            setIsScreenBlocked(false);
        }
    };

    // 1. Kiểm tra ngay lập tức khi vào (cho trường hợp đã chia màn hình từ trước)
    checkSplitScreenState();

    const handleVisibilityChange = () => {
        if (document.hidden) {
            recordViolation("Bạn đã chuyển sang Tab khác hoặc thu nhỏ trình duyệt!");
        }
    };

    const handleBlur = () => {
        // Blur xảy ra khi mất focus (click ra ngoài, alt+tab, mở app khác)
        recordViolation("Bạn đã rời khỏi màn hình làm bài!");
    };

    const handleContextMenu = (e: Event) => {
        e.preventDefault();
        // Không tính vi phạm, chỉ chặn chuột phải
    };

    const handleKeyDown = (e: KeyboardEvent) => {
        // F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+U
        if (
            e.key === 'F12' || 
            (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) || 
            (e.ctrlKey && e.key === 'u')
        ) {
            e.preventDefault();
            recordViolation("Không được mở Developer Tools!");
        }

        // PrintScreen
        if (e.key === 'PrintScreen') {
             recordViolation("Phát hiện thao tác chụp màn hình!");
        }
    };
    
    const handleCopy = (e: ClipboardEvent) => {
        e.preventDefault();
        recordViolation("Cấm sao chép nội dung câu hỏi!");
    };

    // --- NEW: RESIZE DETECTION (SPLIT SCREEN / KEYBOARD) ---
    const handleResize = () => {
        // 1. Check hành động thay đổi kích thước đột ngột (Resize Action)
        const currentW = window.innerWidth;
        const currentH = window.innerHeight;
        const initialW = initialWindowSize.current.width;
        const initialH = initialWindowSize.current.height;

        if (Math.abs(currentW - initialW) > 150 || Math.abs(currentH - initialH) > 150) {
            recordViolation("Cảnh báo: Kích thước màn hình thay đổi bất thường!");
        }

        // 2. Check trạng thái màn hình hiện tại (Resize State)
        checkSplitScreenState();
    };

    // Attach listeners
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('resize', handleResize); // Add Resize
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('copy', handleCopy);
    document.addEventListener('cut', handleCopy);
    document.addEventListener('paste', handleCopy);

    // Chạy check định kỳ mỗi 2 giây để đảm bảo (phòng trường hợp event không nổ)
    const intervalCheck = setInterval(checkSplitScreenState, 2000);

    // Bẫy DevTools (F12) - Làm đóng băng trình duyệt nếu mở F12
    const devToolsTrap = setInterval(() => {
        const start = Date.now();
        // eslint-disable-next-line no-debugger
        debugger;
        const end = Date.now();
        if (end - start > 100) {
            recordViolation("Phát hiện mở công cụ dành cho nhà phát triển (DevTools)!");
        }
    }, 1000);

    return () => {
        // Cleanup
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('blur', handleBlur);
        window.removeEventListener('resize', handleResize);
        document.removeEventListener('contextmenu', handleContextMenu);
        document.removeEventListener('keydown', handleKeyDown);
        document.removeEventListener('copy', handleCopy);
        document.removeEventListener('cut', handleCopy);
        document.removeEventListener('paste', handleCopy);
        clearInterval(intervalCheck);
        clearInterval(devToolsTrap);
    };
  }, [student, isSubmitted, isReviewMode]);

  const recordViolation = (msg: string) => {
      const now = Date.now();
      // DEBOUNCE: Nếu vi phạm xảy ra quá gần nhau (trong vòng 2000ms), bỏ qua
      if (now - lastViolationTimeRef.current < 2000) {
          return;
      }
      
      lastViolationTimeRef.current = now; // Cập nhật thời gian vi phạm mới nhất

      violationRef.current += 1;
      setViolationCount(violationRef.current);
      setCheatMessage(msg);
      setShowCheatModal(true);
  };

  // Timer Effect
  useEffect(() => {
    if (isReviewMode || isSubmitted || timeLeft === null) return;
    
    if (timeLeft <= 0) {
        finishQuiz(true); // Hết giờ thì vẫn nộp bài
        return;
    }

    const timer = setInterval(() => {
        setTimeLeft(prev => (prev !== null && prev > 0) ? prev - 1 : 0);
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, isSubmitted, isReviewMode]);

  const handleSelect = (qId: string, optIdx: number) => {
    if (isSubmitted || isReviewMode) return; 
    
    const currentQ = questionsToRender.find(q => q.id === qId);
    if (!currentQ) return;

    if (!student) {
        // Free mode: Instant feedback
        if (answers[qId] !== undefined) return; 
        const isCorrect = optIdx === currentQ.correctIndex;
        setAnswers(prev => ({ ...prev, [qId]: optIdx }));
        setFeedback(prev => ({ ...prev, [qId]: isCorrect }));
        return;
    }

    setAnswers(prev => ({ ...prev, [qId]: optIdx }));
  };

  const finishQuiz = async (forceSubmit = false) => {
    if (isSubmitted || isReviewMode) return;

    // --- LOGIC XÁC NHẬN NỘP BÀI ---
    // Nếu forceSubmit (do hết giờ) thì bỏ qua confirm
    if (!forceSubmit && student) {
        const missing = questionsToRender
            .map((q, idx) => (answers[q.id] === undefined ? idx + 1 : null))
            .filter((idx): idx is number => idx !== null);

        setUnansweredList(missing);
        setShowSubmitConfirm(true);
        return;
    }

    // --- TÍNH ĐIỂM & CHI TIẾT ---
    let correctCount = 0;
    let wrongCount = 0;
    let skippedCount = 0;
    
    const feedbackMap: Record<string, boolean> = {};
    const listCorrect: number[] = [];
    const listWrong: number[] = [];
    const listSkipped: number[] = [];
    const questionOrderIds = questionsToRender.map(q => q.id);

    questionsToRender.forEach((q, idx) => {
        const selected = answers[q.id];
        const qNum = idx + 1; 

        if (student) {
            const isCorrect = selected === q.correctIndex;
            feedbackMap[q.id] = isCorrect;
            
            if (selected === undefined) {
                skippedCount++;
                listSkipped.push(qNum);
            } else if (isCorrect) {
                correctCount++;
                listCorrect.push(qNum);
            } else {
                wrongCount++;
                listWrong.push(qNum);
            }
        }
    });

    if (student) {
        setFeedback(feedbackMap);
    } else {
        correctCount = Object.values(feedback).filter(Boolean).length;
    }
    
    const finalScore = (correctCount / quiz.questions.length) * maxScore;
    const durationSeconds = Math.floor((Date.now() - startTimeRef.current) / 1000);
    
    let currentAttempt = 1;

    setIsSubmitted(true);
    setShowSubmitConfirm(false);
    setShowCheatModal(false); // Tắt modal cảnh báo nếu đang hiện
    setIsScreenBlocked(false); // Tắt block màn hình nếu đã nộp

    // --- XỬ LÝ LƯU DB & TÍNH LẦN THI ---
    if (student) {
        const answerHistoryStr = questionsToRender.map((q, idx) => {
            const selected = answers[q.id];
            const char = selected !== undefined ? String.fromCharCode(65 + selected) : '_';
            return `${idx + 1}.${char}`;
        }).join(', ');

        try {
            // Calculate Attempt Number by counting existing results
            const qHistory = query(
                collection(db, "quiz_results"),
                where("studentId", "==", student.id),
                where("quizId", "==", quiz.id)
            );
            const snap = await getDocs(qHistory);
            currentAttempt = snap.size + 1;

            await addDoc(collection(db, "quiz_results"), {
                quizId: quiz.id,
                quizTitle: quiz.title,
                studentId: student.id,
                studentName: student.fullName,
                classId: student.classId,
                score: finalScore,
                maxScore: maxScore,
                correctCount: correctCount,
                totalQuestions: quiz.questions.length,
                timestamp: Date.now(),
                duration: durationSeconds,
                attemptNumber: currentAttempt, // SAVE ATTEMPT
                answerHistory: answerHistoryStr,
                quizVariant: quizVariantCode ? `Mã ${quizVariantCode}` : 'Gốc',
                
                detailStats: {
                    correct: listCorrect,
                    wrong: listWrong,
                    skipped: listSkipped
                },
                questionOrder: questionOrderIds,
                userAnswers: answers,
                questionSnapshot: questionsToRender,
                violationCount: violationRef.current // Lưu số lần gian lận vào kết quả
            });
        } catch (e) {
            console.error("Error saving result", e);
            alert("Không thể lưu kết quả. Vui lòng kiểm tra mạng.");
        }
    }
    
    // Set stats for modal
    setResultStats({
        correct: correctCount,
        wrong: wrongCount,
        skipped: skippedCount,
        score: finalScore,
        duration: durationSeconds,
        attemptNumber: currentAttempt
    });

    setTimeout(() => setShowResultModal(true), 100);
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const formatDurationText = (seconds: number) => {
      const m = Math.floor(seconds / 60);
      const s = seconds % 60;
      if (m > 0) return `${m} phút ${s} giây`;
      return `${s} giây`;
  }

  const completedCount = Object.keys(answers).length;

  const renderResultModal = () => {
      if (!resultStats) return null;

      const percent = resultStats.correct / quiz.questions.length;
      let title = "Hoàn thành!";
      let colorClass = "text-blue-600";
      let msg = "Bạn đã cố gắng hết sức!";

      if (percent >= 0.8) {
          title = "Xuất sắc!";
          colorClass = "text-green-600";
          msg = "Kiến thức của bạn rất vững vàng. Tiếp tục phát huy nhé! 🎉";
      } else if (percent >= 0.5) {
          title = "Khá tốt!";
          colorClass = "text-blue-600";
          msg = "Bạn đã nắm được cơ bản, nhưng cần ôn luyện thêm một chút. 💪";
      } else {
          title = "Cần cố gắng!";
          colorClass = "text-orange-600";
          msg = "Đừng nản lòng! Hãy xem lại các câu sai để rút kinh nghiệm nhé. 📚";
      }

      return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 text-center animate-[bounce_0.3s_ease-out] border border-gray-200">
                <Trophy className={`w-16 h-16 mx-auto mb-2 ${colorClass}`} />
                <h2 className={`text-2xl md:text-3xl font-bold mb-2 ${colorClass}`}>{title}</h2>
                <div className="text-4xl md:text-5xl font-bold text-gray-800 my-4">
                    {resultStats.score.toFixed(2)} <span className="text-lg md:text-xl text-gray-400 font-normal">/ {maxScore}</span>
                </div>
                <p className="text-gray-600 mb-6 text-base font-medium italic">"{msg}"</p>
                
                {/* Stats Grid */}
                <div className="grid grid-cols-2 gap-3 mb-6">
                    <div className="bg-green-50 p-3 rounded-xl border border-green-100">
                        <div className="text-xs text-gray-500 font-bold uppercase">Làm đúng</div>
                        <div className="font-bold text-xl text-green-600">{resultStats.correct}</div>
                    </div>
                    <div className="bg-red-50 p-3 rounded-xl border border-red-100">
                        <div className="text-xs text-gray-500 font-bold uppercase">Làm sai</div>
                        <div className="font-bold text-xl text-red-600">{resultStats.wrong}</div>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                        <div className="text-xs text-gray-500 font-bold uppercase">Bỏ trống</div>
                        <div className="font-bold text-xl text-gray-600">{resultStats.skipped}</div>
                    </div>
                    <div className="bg-blue-50 p-3 rounded-xl border border-blue-100">
                        <div className="text-xs text-gray-500 font-bold uppercase">Thời gian</div>
                        <div className="font-bold text-lg text-blue-600 whitespace-nowrap">{formatDurationText(resultStats.duration)}</div>
                    </div>
                </div>

                <div className="text-sm text-gray-400 mb-6 font-medium">
                    Đây là lần làm bài thứ <b className="text-gray-700">{resultStats.attemptNumber}</b> của bạn.
                    {violationCount > 0 && <div className="text-red-500 font-bold mt-1">Hệ thống đã ghi nhận {violationCount} lần gian lận.</div>}
                </div>

                <div className="flex gap-3">
                    <button 
                        onClick={onBack}
                        className="flex-1 py-3 border border-gray-300 rounded-xl font-bold text-gray-600 hover:bg-gray-100 flex items-center justify-center transition"
                    >
                        <Home className="w-5 h-5 mr-2"/> Trang chủ
                    </button>
                    <button 
                        onClick={() => setShowResultModal(false)}
                        className="flex-1 py-3 bg-brand-600 text-white rounded-xl font-bold hover:bg-brand-700 shadow-lg flex items-center justify-center transition transform hover:scale-105"
                    >
                        <RotateCcw className="w-5 h-5 mr-2"/> Xem lại bài
                    </button>
                </div>
            </div>
        </div>
      );
  }

  if (questionsToRender.length === 0 && quiz.questions.length > 0) {
      return <div className="min-h-screen flex items-center justify-center text-gray-500">Đang chuẩn bị đề thi...</div>;
  }

  const iframeSrc = ((isSubmitted || isReviewMode) && quiz.showSolutions && quiz.solutionPdfUrl) 
      ? (quiz.solutionPdfUrl?.includes('drive.google.com') ? quiz.solutionPdfUrl.replace(/\/view.*$/, '/preview') : `${quiz.solutionPdfUrl}#toolbar=0&navpanes=0`) 
      : (quiz.pdfUrl?.includes('drive.google.com') ? quiz.pdfUrl.replace(/\/view.*$/, '/preview') : `${quiz.pdfUrl}#toolbar=0&navpanes=0`);
  const isDriveLink = iframeSrc?.includes('drive.google.com');

  // Obfuscate the iframe source to hide it from casual F12 inspection
  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <style>
            body, html { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
            iframe { width: 100%; height: 100%; border: none; }
        </style>
    </head>
    <body oncontextmenu="return false;">
        <iframe src="${iframeSrc}"></iframe>
    </body>
    </html>
  `;
  const encodedHtml = btoa(unescape(encodeURIComponent(htmlContent)));
  const obfuscatedSrc = `data:text/html;base64,${encodedHtml}`;

  // --- PREVENT SELECTION CSS CLASS ---
  // Add 'select-none' to prevent text highlighting
  return (
    <div className={`max-w-3xl md:max-w-7xl mx-auto pb-20 px-4 md:px-0 select-none ${student && !isSubmitted && !isReviewMode ? 'cursor-default' : ''}`}>
      
      {/* Sticky Header */}
      <div className={`sticky top-0 bg-white/95 backdrop-blur z-20 py-4 border-b mb-8 flex justify-between items-center px-4 -mx-4 sm:mx-0 sm:rounded-b-lg shadow-sm ${isReviewMode ? 'border-orange-200 bg-orange-50/95' : ''}`}>
        <button onClick={onBack} className="text-gray-500 hover:text-gray-800 text-sm md:text-base flex items-center font-medium px-3 py-2 rounded-lg hover:bg-gray-100 transition">
           <ChevronLeft className="w-5 h-5 mr-1" /> {student ? "Thoát" : (isReviewMode ? "Đóng" : "Thoát")}
        </button>
        
        {isReviewMode ? (
            <div className="flex items-center text-orange-800 font-bold bg-orange-100 px-4 py-1.5 rounded-full animate-[fadeIn_0.5s] text-xs md:text-sm">
                <Eye className="w-4 h-4 md:w-5 md:h-5 mr-2"/> 
                <span className="hidden md:inline">ĐANG XEM LẠI BÀI LÀM: </span>
                <span className="md:ml-1 uppercase">{reviewResult?.studentName}</span>
            </div>
        ) : (
            <div className="flex items-center gap-2 md:gap-6">
                {quizVariantCode && (
                    <div className="hidden md:flex items-center bg-purple-100 text-purple-700 px-3 py-1.5 rounded border border-purple-200 shadow-sm font-bold text-sm animate-[fadeIn_0.5s]">
                        <Shuffle className="w-4 h-4 mr-2"/> Mã Đề: {quizVariantCode}
                    </div>
                )}
                
                {/* Violation Counter (Only for Student) */}
                {student && !isSubmitted && (
                    <div className={`flex items-center font-bold text-sm border px-3 py-1.5 rounded shadow-sm transition-colors duration-300 ${violationCount > 0 ? 'bg-red-100 text-red-600 border-red-200 animate-pulse' : 'bg-green-50 text-green-700 border-green-200'}`}>
                        <ShieldAlert className="w-4 h-4 mr-2"/>
                        <span className="hidden md:inline mr-1">Cảnh báo:</span> {violationCount}
                    </div>
                )}

                {/* Điểm số trực tiếp cho Free Mode */}
                {!student && !isSubmitted && (
                    <div className="flex items-center text-green-700 bg-green-50 px-3 py-1 rounded-full border border-green-200 shadow-sm">
                        <CheckCircle2 className="w-4 h-4 md:w-5 md:h-5 mr-1 md:mr-2" />
                        <span className="font-bold text-sm md:text-lg mr-2">{liveCorrectCount}/{quiz.questions.length}</span>
                        <span className="font-bold text-sm md:text-lg text-brand-600 border-l border-green-200 pl-2">
                            {liveScore.toFixed(2)}đ
                        </span>
                    </div>
                )}

                {timeLeft !== null && !isSubmitted && (
                    <div className={`text-lg md:text-xl font-mono font-bold flex items-center ${timeLeft < 60 ? 'text-red-600 animate-pulse' : 'text-gray-700'}`}>
                        <Clock className="w-5 h-5 mr-1 md:mr-2"/> {formatTime(timeLeft)}
                    </div>
                )}

                {isSubmitted && (
                    <button 
                        onClick={() => setShowResultModal(true)}
                        className="flex flex-col items-end bg-brand-50 px-4 py-1 rounded-lg border border-brand-100 cursor-pointer hover:bg-brand-100 transition animate-pulse"
                    >
                        <span className="text-xs text-brand-500 uppercase tracking-wide font-bold">Kết quả</span>
                        <span className="text-xl font-bold text-brand-700">
                            {((Object.values(feedback).filter(Boolean).length / quiz.questions.length) * maxScore).toFixed(2)}đ
                        </span>
                    </button>
                )}
            </div>
        )}
      </div>

      <div className="text-center mb-10">
          <h1 className="text-2xl md:text-4xl font-bold text-brand-800 mb-2">{quiz.title}</h1>
          <div className="flex justify-center items-center gap-3 text-gray-500 text-sm">
              <span>{quiz.timeLimit ? `Thời gian: ${quiz.timeLimit} phút` : 'Không giới hạn thời gian'}</span>
              <span>•</span>
              <span>Thang điểm: {maxScore}</span>
              {quizVariantCode && <span className="md:hidden font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded">• Mã: {quizVariantCode}</span>}
          </div>
          {/* Anti-cheat Warning Text */}
          {student && !isSubmitted && !isReviewMode && (
              <div className="mt-4 inline-flex items-center text-xs text-amber-600 bg-amber-50 px-3 py-1 rounded-full border border-amber-200">
                  <Lock className="w-3 h-3 mr-1"/> Hệ thống giám sát đang bật: Cấm thoát màn hình, mở tab khác.
              </div>
          )}
      </div>

      {quiz.isPdfMode ? (
          <div className="flex flex-col md:flex-row gap-6">
              <div className="flex-1 h-[60vh] md:h-[calc(100vh-120px)] sticky top-20 md:top-24 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden relative z-10">
                  {/* Overlay to prevent right click / interaction with iframe if possible */}
                  <div className="absolute inset-0 z-10 pointer-events-none"></div>
                  {/* Block the pop-out button specifically just in case */}
                  {isDriveLink && (
                      <div className="absolute top-0 right-0 w-16 h-14 z-10 bg-transparent cursor-not-allowed" title="Protected"></div>
                  )}
                  <iframe 
                      src={obfuscatedSrc} 
                      className={`w-full border-0 relative z-0 ${isDriveLink ? 'h-[calc(100%+64px)] -mt-16' : 'h-full'}`} 
                      onContextMenu={(e) => e.preventDefault()}
                  />
              </div>
              <div className="w-full md:w-64 lg:w-72 shrink-0 bg-white p-3 rounded-xl border border-gray-200 shadow-sm flex flex-col">
                  <h3 className="font-bold text-lg mb-4 text-center bg-gray-100 py-2 rounded text-gray-700">Phiếu Trả Lời</h3>
                  <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-3">
                      {questionsToRender.map((q, idx) => {
                          const isAnswered = answers[q.id] !== undefined;
                          const selectedIdx = answers[q.id];
                          const showResult = isSubmitted || (!student && isAnswered) || isReviewMode;
                          const isCorrect = showResult ? feedback[q.id] : undefined;
                          const isSkipped = showResult && !isAnswered;

                          let rowClass = "border border-gray-200 p-3 rounded-lg bg-white";
                          if (showResult) {
                              if (isSkipped) rowClass = "border-gray-300 bg-gray-50";
                              else if (isCorrect) rowClass = "border-green-500 bg-green-50";
                              else rowClass = "border-red-500 bg-red-50";
                          } else if (isAnswered) {
                              rowClass = "border-brand-300 bg-brand-50";
                          }

                          return (
                              <div key={q.id} className={rowClass}>
                                  <div className="flex items-center justify-between mb-2">
                                      <span className="font-bold text-gray-700">Câu {idx + 1}</span>
                                      {showResult && (
                                          <span className="text-sm font-bold">
                                              {isSkipped ? <span className="text-gray-500">Bỏ trống</span> : isCorrect ? <span className="text-green-600">Đúng</span> : <span className="text-red-600">Sai</span>}
                                          </span>
                                      )}
                                  </div>
                                  <div className="flex gap-2 justify-between">
                                      {['A', 'B', 'C', 'D'].map((opt, oIdx) => {
                                          let btnClass = "flex-1 py-2 rounded border font-bold text-sm transition-colors";
                                          if (showResult) {
                                              if (oIdx === q.correctIndex) {
                                                  btnClass += " bg-green-500 border-green-600 text-white";
                                              } else if (oIdx === selectedIdx && !isCorrect) {
                                                  btnClass += " bg-red-500 border-red-600 text-white";
                                              } else {
                                                  btnClass += " bg-gray-100 border-gray-200 text-gray-400";
                                              }
                                          } else {
                                              if (oIdx === selectedIdx) {
                                                  btnClass += " bg-brand-600 border-brand-700 text-white";
                                              } else {
                                                  btnClass += " bg-white border-gray-300 text-gray-600 hover:bg-gray-50";
                                              }
                                          }
                                          return (
                                              <button
                                                  key={oIdx}
                                                  disabled={showResult}
                                                  onClick={() => handleSelect(q.id, oIdx)}
                                                  className={btnClass}
                                              >
                                                  {opt}
                                              </button>
                                          );
                                      })}
                                  </div>
                              </div>
                          );
                      })}
                  </div>
              </div>
          </div>
      ) : (
          <div className="space-y-8 md:space-y-12">
            {questionsToRender.map((q, idx) => {
              const isAnswered = answers[q.id] !== undefined;
              const selectedIdx = answers[q.id];
              
              const showResult = isSubmitted || (!student && isAnswered) || isReviewMode;
              const isCorrect = showResult ? feedback[q.id] : undefined;
              const isSkipped = showResult && !isAnswered;

              // Border color based on status
              let containerClass = "";
              if (!showResult) {
                  containerClass = isAnswered ? 'border-brand-300' : 'border-gray-100 hover:border-brand-200';
              } else {
                  if (isSkipped) containerClass = 'border-gray-300 bg-white'; // White for skipped
                  else if (isCorrect) containerClass = 'border-green-600 bg-green-50/50'; // Darker border
                  else containerClass = 'border-red-600 bg-red-50/50'; // Darker border
              }

              return (
                <div 
                  key={q.id} 
                  className={`bg-white p-6 md:p-8 rounded-xl border-2 transition-all shadow-sm ${containerClass}`}
                >
                  <div className="flex justify-between items-start mb-6">
                    <div className="font-bold text-gray-500 text-sm md:text-lg uppercase bg-gray-100 px-3 py-1 rounded">Câu {idx + 1}</div>
                    {showResult && (
                      <div>
                        {isSkipped ? (
                            <span className="flex items-center text-gray-600 font-bold text-sm md:text-base bg-gray-100 px-3 py-1.5 rounded-full border border-gray-300">
                                <HelpCircle className="w-5 h-5 mr-2"/> Bỏ Trống
                            </span>
                        ) : isCorrect ? (
                          <span className="flex items-center text-green-700 font-bold text-sm md:text-base bg-green-200 px-3 py-1.5 rounded-full"><CheckCircle2 className="w-5 h-5 mr-2"/> Đúng</span>
                        ) : (
                          <span className="flex items-center text-red-700 font-bold text-sm md:text-base bg-red-200 px-3 py-1.5 rounded-full"><XCircle className="w-5 h-5 mr-2"/> Sai</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="text-lg md:text-2xl text-gray-800 mb-8 leading-relaxed md:leading-loose pointer-events-none">
                    <MathRenderer content={q.text} />
                  </div>
                  
                  {q.image && (
                    <div className="mb-8 flex justify-center pointer-events-none">
                      <img 
                        src={q.image} 
                        alt={`Hình minh họa câu ${idx + 1}`} 
                        className="max-h-64 md:max-h-96 rounded-lg border border-gray-200 shadow-sm object-contain bg-white"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                    {q.options.map((opt, oIdx) => {
                      let btnClass = "border border-gray-200 hover:bg-gray-50";
                      let labelClass = "text-gray-400 font-bold";
                      
                      if (showResult) {
                          if (oIdx === q.correctIndex) {
                              // Đáp án đúng luôn hiện màu xanh đậm hơn
                              btnClass = "bg-green-200 border-green-600 text-green-900 font-bold shadow-md";
                              labelClass = "text-green-800 font-black";
                          } else if (oIdx === selectedIdx && !isCorrect) {
                              // Chọn sai hiện màu đỏ đậm hơn
                              btnClass = "bg-red-200 border-red-600 text-red-900 font-bold shadow-md";
                              labelClass = "text-red-800 font-black";
                          } else {
                              // Các câu còn lại mờ đi
                              btnClass = "opacity-50 grayscale border-gray-100";
                          }
                      } else {
                          if (oIdx === selectedIdx) {
                            btnClass = "bg-brand-100 border-brand-500 text-brand-900 font-medium shadow-inner";
                            labelClass = "text-brand-700 font-bold";
                          } else {
                            btnClass = "bg-white cursor-pointer hover:border-brand-300 hover:shadow-md";
                          }
                      }

                      return (
                        <button
                          key={oIdx}
                          disabled={showResult} // Disable click in review/submitted mode
                          onClick={() => handleSelect(q.id, oIdx)}
                          className={`w-full text-left p-4 md:p-6 rounded-xl transition-all relative flex items-start text-base md:text-xl ${btnClass}`}
                        >
                          <span className={`mr-4 w-8 ${labelClass} text-lg md:text-2xl`}>{String.fromCharCode(65 + oIdx)}.</span>
                          <div className="flex-1 text-inherit pt-0.5 pointer-events-none">
                            <MathRenderer content={opt} inline />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* EXPLANATION SECTION */}
                  {showResult && quiz.showSolutions && (q.explanation || q.explanationImage) && (
                    <div className="mt-6 p-4 md:p-6 bg-blue-50 border border-blue-200 rounded-xl animate-[fadeIn_0.5s_ease-out]">
                        <h4 className="font-bold text-blue-800 mb-3 flex items-center text-sm md:text-base">
                            <HelpCircle className="w-5 h-5 mr-2"/> Lời giải chi tiết:
                        </h4>
                        {q.explanation && (
                            <div className="text-gray-800 text-base md:text-lg leading-relaxed">
                                <MathRenderer content={q.explanation} />
                            </div>
                        )}
                        {q.explanationImage && (
                            <div className="mt-4 flex justify-center">
                                <img 
                                    src={q.explanationImage} 
                                    alt="Hình ảnh lời giải" 
                                    className="max-h-64 md:max-h-96 rounded-lg border border-blue-200 shadow-sm object-contain bg-white"
                                />
                            </div>
                        )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
      )}
      
      {/* Nút nộp bài - UPDATED SIZE FOR MOBILE */}
      {!isSubmitted && !isReviewMode && (
         <div className="mt-8 md:mt-12 p-4 md:p-8 bg-white rounded-xl md:rounded-2xl text-center border border-brand-100 shadow-lg sticky bottom-4 z-20">
            <p className="mb-2 md:mb-4 text-sm md:text-base text-gray-500">Đã làm {completedCount}/{quiz.questions.length} câu</p>
            <button 
                onClick={() => finishQuiz(false)}
                className="bg-brand-600 text-white px-6 py-3 md:px-12 md:py-4 text-base md:text-lg rounded-xl font-bold hover:bg-brand-700 shadow-lg transition transform hover:scale-105 active:scale-95 w-full md:w-auto"
            >
               {student ? "Nộp Bài" : "Kết Thúc & Xem Điểm"}
            </button>
         </div>
      )}
      
      {/* Nút xem lại kết quả (hiện khi đã nộp nhưng tắt modal) - CHỈ HIỆN KHI VỪA NỘP XONG */}
      {isSubmitted && !showResultModal && !isReviewMode && (
          <div className="mt-12 p-8 bg-green-50 rounded-2xl text-center border border-green-100 shadow-lg sticky bottom-4 z-20">
             <div className="flex justify-center gap-4">
                 <button onClick={() => setShowResultModal(true)} className="bg-green-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-green-700 shadow transition flex items-center">
                    <Trophy className="w-5 h-5 mr-2"/> Xem Tổng Kết
                 </button>
                 <button onClick={onBack} className="bg-gray-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-gray-700 shadow transition flex items-center">
                    <Home className="w-5 h-5 mr-2"/> Trang chủ
                 </button>
             </div>
          </div>
      )}

      {/* MODAL CONFIRM SUBMIT */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
            <div className="bg-white p-8 rounded-xl max-w-sm w-full text-center shadow-2xl animate-[bounce_0.2s_ease-out]">
                <AlertTriangle className="w-12 h-12 text-yellow-500 mx-auto mb-4"/>
                <h3 className="font-bold text-xl mb-2 text-gray-800">Xác nhận nộp bài?</h3>
                
                {unansweredList.length > 0 ? (
                  <div className="mb-6 bg-yellow-50 p-3 rounded-lg border border-yellow-200">
                    <p className="text-yellow-800 text-sm font-bold mb-1">Bạn đã làm {quiz.questions.length - unansweredList.length}/{quiz.questions.length} câu.</p>
                    <p className="text-yellow-800 text-sm font-bold mb-1">Bỏ trống {unansweredList.length} câu:</p>
                    <p className="text-gray-600 text-xs break-words leading-relaxed">
                        {unansweredList.join(', ')}
                    </p>
                    <p className="text-red-500 text-xs mt-2 italic">Các câu này sẽ bị tính 0 điểm.</p>
                  </div>
                ) : (
                   <div className="mb-6 bg-green-50 p-3 rounded-lg border border-green-200">
                       <p className="text-green-800 text-sm font-bold mb-1">Bạn đã làm {quiz.questions.length}/{quiz.questions.length} câu.</p>
                       <p className="text-gray-500 text-sm">Bạn đã hoàn thành tất cả câu hỏi.</p>
                   </div>
                )}

                <div className="flex gap-3">
                    <button 
                      onClick={() => setShowSubmitConfirm(false)} 
                      className="flex-1 py-3 bg-gray-100 font-bold rounded-lg text-gray-700 hover:bg-gray-200"
                    >
                      Xem lại
                    </button>
                    <button 
                      onClick={() => finishQuiz(true)} 
                      className="flex-1 py-3 bg-brand-600 text-white font-bold rounded-lg hover:bg-brand-700 shadow-lg"
                    >
                      Nộp ngay
                    </button>
                </div>
            </div>
        </div>
      )}

      {/* ANTI-CHEAT WARNING MODAL (BLUFF MODE) */}
      {showCheatModal && (
          <div className="fixed inset-0 bg-red-900/90 backdrop-blur-md flex items-center justify-center z-[110] p-4">
              <div className="bg-white p-8 rounded-2xl max-w-sm w-full text-center shadow-[0_0_50px_rgba(255,0,0,0.5)] border-4 border-red-500 animate-[pulse_0.5s_infinite]">
                   <ShieldAlert className="w-20 h-20 text-red-600 mx-auto mb-4 animate-bounce"/>
                   <h2 className="text-3xl font-black text-red-600 mb-2 uppercase tracking-widest">VI PHẠM QUY CHẾ!</h2>
                   <p className="text-gray-800 font-bold text-lg mb-2">{cheatMessage}</p>
                   <div className="bg-red-50 border border-red-200 p-4 rounded-xl mb-6">
                        <p className="text-sm text-red-800 mb-1">Cảnh báo vi phạm lần thứ:</p>
                        <p className="text-4xl font-black text-red-600">{violationCount}</p>
                        <p className="text-xs text-red-500 mt-2 italic font-bold">
                            Hệ thống đã ghi lại hành vi này vào lịch sử bài thi.<br/>
                            Giáo viên sẽ xem xét trừ điểm hoặc hủy bài thi!
                        </p>
                   </div>
                   
                   <button 
                       onClick={() => setShowCheatModal(false)}
                       className="w-full py-4 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 shadow-lg text-lg uppercase"
                   >
                       Tôi đã hiểu & Quay lại làm bài
                   </button>
              </div>
          </div>
      )}

      {/* FULL SCREEN BLOCKER (SPLIT SCREEN DETECTED) */}
      {isScreenBlocked && student && !isSubmitted && !isReviewMode && (
          <div className="fixed inset-0 z-[9999] bg-red-900 flex flex-col items-center justify-center text-center p-6 animate-[fadeIn_0.2s]">
              <Maximize className="w-24 h-24 text-white mb-6 animate-pulse"/>
              <h1 className="text-3xl font-black text-white mb-4 uppercase">CẢNH BÁO CHIA MÀN HÌNH</h1>
              <p className="text-red-100 text-lg mb-8 max-w-md leading-relaxed">
                  Hệ thống phát hiện màn hình của bạn bị thu nhỏ hoặc đang ở chế độ <b>Chia đôi màn hình (Split Screen)</b>.
                  <br/><br/>
                  Để đảm bảo công bằng, vui lòng tắt chế độ chia màn hình và mở ứng dụng <b>Toàn màn hình</b> để tiếp tục làm bài.
              </p>
              <div className="bg-black/30 p-4 rounded-lg text-red-200 text-sm font-mono border border-red-500/50">
                  <p>Trạng thái: ĐANG BỊ KHÓA 🔒</p>
                  <p>Hành động này đã được ghi lại.</p>
              </div>
          </div>
      )}

      {/* RESULT MODAL */}
      {showResultModal && renderResultModal()}
    </div>
  );
};
