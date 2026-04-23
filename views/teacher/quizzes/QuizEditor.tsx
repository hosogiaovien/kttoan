
import React, { useState, useEffect } from 'react';
import { collection, addDoc, updateDoc, doc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../../firebase';
import { Quiz, Question, TeacherProfile } from '../../../types';
import { Save, X, Trash2, ClipboardPaste, CalendarClock, Shuffle, Lock, Unlock, CalendarOff } from 'lucide-react';

interface QuizEditorProps {
  profile: TeacherProfile;
  quizToEdit?: Quiz | null;
  classes: { id: string, name: string }[];
  onCancel: () => void;
  onSaveSuccess: () => void;
}

export const QuizEditor: React.FC<QuizEditorProps> = ({ profile, quizToEdit, classes, onCancel, onSaveSuccess }) => {
    // State
    const [newQuizTitle, setNewQuizTitle] = useState('');
    const [newTimeLimit, setNewTimeLimit] = useState(0);
    const [newMaxScore, setNewMaxScore] = useState(10);
    const [newIsPublic, setNewIsPublic] = useState(true);
    const [newAccessCode, setNewAccessCode] = useState('');
    const [newAllowRetake, setNewAllowRetake] = useState(true);
    const [newShuffle, setNewShuffle] = useState(false);
    const [newShowSolutions, setNewShowSolutions] = useState(false);
    const [newAssignedClasses, setNewAssignedClasses] = useState<string[]>([]);
    
    // Schedule States (String format for inputs)
    const [newClassSchedules, setNewClassSchedules] = useState<Record<string, string>>({});
    const [newClassDeadlines, setNewClassDeadlines] = useState<Record<string, string>>({}); 

    const [newQuestions, setNewQuestions] = useState<Question[]>([]);
    const [importMode, setImportMode] = useState<'manual' | 'bulk' | 'pdf'>('manual');
    const [bulkContent, setBulkContent] = useState('');
    const [bulkAnswers, setBulkAnswers] = useState('');
    const [bulkExplanations, setBulkExplanations] = useState('');
    
    // PDF Mode States
    const [newIsPdfMode, setNewIsPdfMode] = useState(false);
    const [newPdfUrl, setNewPdfUrl] = useState('');
    const [newSolutionPdfUrl, setNewSolutionPdfUrl] = useState('');
    const [newPdfQuestionCount, setNewPdfQuestionCount] = useState(0);
    const [newPdfAnswers, setNewPdfAnswers] = useState('');

    const [pastingForIndex, setPastingForIndex] = useState<number | null>(null);
    const [pastingTarget, setPastingTarget] = useState<'question' | 'explanation'>('question');

    // Initialize
    useEffect(() => {
        if (quizToEdit) {
            setNewQuizTitle(quizToEdit.title);
            setNewTimeLimit(quizToEdit.timeLimit || 0);
            setNewMaxScore(quizToEdit.maxScore || 10);
            setNewIsPublic(quizToEdit.isPublic !== false);
            setNewAccessCode(quizToEdit.accessCode || '');
            setNewAllowRetake(quizToEdit.allowRetake !== false);
            setNewShuffle(quizToEdit.shuffleQuestions || false);
            setNewShowSolutions(quizToEdit.showSolutions || false);
            setNewAssignedClasses(quizToEdit.assignedClassIds || []);
            setNewQuestions(quizToEdit.questions || []);
            
            // PDF Mode Init
            setNewIsPdfMode(quizToEdit.isPdfMode || false);
            setNewPdfUrl(quizToEdit.pdfUrl || '');
            setNewSolutionPdfUrl(quizToEdit.solutionPdfUrl || '');
            if (quizToEdit.isPdfMode) {
                setImportMode('pdf');
                setNewPdfQuestionCount(quizToEdit.questions.length);
                // Generate quick answers string from questions
                const ansStr = quizToEdit.questions.map((q, idx) => `${idx + 1}.${String.fromCharCode(65 + q.correctIndex)}`).join(' ');
                setNewPdfAnswers(ansStr);
            }

            // Load Open Times
            const schedules: Record<string, string> = {};
            if (quizToEdit.classSchedules) {
                Object.entries(quizToEdit.classSchedules).forEach(([cId, ts]) => {
                    const d = new Date(ts as number);
                    const offset = d.getTimezoneOffset() * 60000;
                    schedules[cId] = (new Date(d.getTime() - offset)).toISOString().slice(0, 16);
                });
            }
            setNewClassSchedules(schedules);

            // Load Close Times
            const deadlines: Record<string, string> = {};
            if (quizToEdit.classDeadlines) {
                Object.entries(quizToEdit.classDeadlines).forEach(([cId, ts]) => {
                    const d = new Date(ts as number);
                    const offset = d.getTimezoneOffset() * 60000;
                    deadlines[cId] = (new Date(d.getTime() - offset)).toISOString().slice(0, 16);
                });
            }
            setNewClassDeadlines(deadlines);

        } else {
            // Defaults for new quiz
            setNewQuestions([{id: Date.now().toString(), text:'', options:['','','',''], correctIndex:0}]);
        }
    }, [quizToEdit]);

    // --- IMAGE COMPRESSION LOGIC ---
    const compressImage = (base64Str: string, maxWidth = 800, quality = 0.7): Promise<string> => {
        return new Promise((resolve) => {
            const img = new Image();
            img.src = base64Str;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let width = img.width;
                let height = img.height;

                // Calculate new dimensions
                if (width > maxWidth) {
                    height *= maxWidth / width;
                    width = maxWidth;
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(img, 0, 0, width, height);
                    // Convert to JPEG with quality 0.7 (significant size reduction)
                    resolve(canvas.toDataURL('image/jpeg', quality));
                } else {
                    resolve(base64Str); // Fallback if canvas fails
                }
            };
            img.onerror = () => resolve(base64Str); // Fallback on error
        });
    };

    const processPastedImage = (blob: Blob): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                const rawBase64 = e.target?.result as string;
                try {
                    // Compress before returning
                    const compressedBase64 = await compressImage(rawBase64);
                    resolve(compressedBase64);
                } catch (err) {
                    // If compression fails, return raw
                    resolve(rawBase64);
                }
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    };
    // -------------------------------

    const pasteImageFromClipboard = async (index: number, target: 'question' | 'explanation' = 'question') => {
        try {
            const clipboardItems = await navigator.clipboard.read();
            for (const item of clipboardItems) {
                const imageType = item.types.find(type => type.startsWith('image/'));
                if (imageType) {
                    const blob = await item.getType(imageType);
                    const base64 = await processPastedImage(blob);
                    const updated = [...newQuestions];
                    if (target === 'question') {
                        updated[index].image = base64;
                    } else {
                        updated[index].explanationImage = base64;
                    }
                    setNewQuestions(updated);
                    return;
                }
            }
            alert("Không tìm thấy hình ảnh trong bộ nhớ tạm (Clipboard).");
        } catch (err) {
            console.warn("Clipboard API blocked", err);
            // Fallback to modal if clipboard API is blocked (e.g. in iframe)
            setPastingForIndex(index);
            setPastingTarget(target);
        }
    };

    const handlePasteEvent = async (e: React.ClipboardEvent) => {
        const target = e.target as HTMLElement;
        if (pastingForIndex === null) {
             if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
        }
        const items = e.clipboardData.items;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                e.preventDefault(); 
                const blob = items[i].getAsFile();
                if (blob && pastingForIndex !== null) {
                    const base64 = await processPastedImage(blob);
                    const updated = [...newQuestions]; 
                    if (pastingTarget === 'question') {
                        updated[pastingForIndex].image = base64;
                    } else {
                        updated[pastingForIndex].explanationImage = base64;
                    }
                    setNewQuestions(updated); 
                    setPastingForIndex(null);
                } 
                return;
            }
        }
    };

    const switchToManualMode = () => {
        setImportMode('manual');
        setNewIsPdfMode(false);
    };

    const switchToBulkMode = () => {
        setNewIsPdfMode(false);
        // Convert existing questions to bulk text format
        if (newQuestions.length > 0) {
            let contentStr = "";
            let answerStr = "";
            let explanationStr = "";

            newQuestions.forEach((q, idx) => {
                // If the question is empty (newly added), skip it
                if (!q.text && q.options.every(o => !o)) return;

                const qNum = idx + 1;
                contentStr += `Câu ${qNum}: ${q.text}\n`;
                contentStr += `A. ${q.options[0] || ''}\n`;
                contentStr += `B. ${q.options[1] || ''}\n`;
                contentStr += `C. ${q.options[2] || ''}\n`;
                contentStr += `D. ${q.options[3] || ''}\n\n`;

                const correctChar = String.fromCharCode(65 + q.correctIndex);
                answerStr += `${qNum}.${correctChar} `;
                
                if (q.explanation) {
                    explanationStr += `Câu ${qNum}:\n${q.explanation}\n\n`;
                }
            });

            setBulkContent(contentStr);
            setBulkAnswers(answerStr);
            setBulkExplanations(explanationStr);
        }
        setImportMode('bulk');
    };

    const handleBulkParse = () => {
        if (!bulkContent.trim()) { alert("Vui lòng nhập nội dung."); return; }
        try {
            const answerMap: Record<number, number> = {};
            if (bulkAnswers.trim()) {
                const answerRegex = /(\d+)[\.\s\t:\-\)]+([A-D])/gi;
                let match; 
                while ((match = answerRegex.exec(bulkAnswers)) !== null) { 
                    answerMap[parseInt(match[1])] = ['A', 'B', 'C', 'D'].indexOf(match[2].toUpperCase()); 
                }
            }
            
            const explanationMap: Record<number, string> = {};
            if (bulkExplanations.trim()) {
                const expBlocks = bulkExplanations.split(/(?:^|\n)(?:Câu|Bài)?\s*(\d+)[\.\:\)]+\s*/i);
                for (let i = 1; i < expBlocks.length; i += 2) {
                    const qNum = parseInt(expBlocks[i]);
                    const expText = expBlocks[i+1].trim();
                    explanationMap[qNum] = expText;
                }
            }

            const rawBlocks = bulkContent.split(/(?:^|\n)(?:Câu|Bài)?\s*\d+[\.\:\)]\s*/i).filter(b => b.trim());
            const parsedQuestions: Question[] = [];
            rawBlocks.forEach((block, idx) => {
                const idxA = block.search(/(?:^|\n|\s)A[\.\)\:]\s/);
                if (idxA !== -1) {
                    let qText = block.substring(0, idxA).trim(); 
                    let optionsPart = block.substring(idxA);
                    const optRegex = /A[\.\)\:]\s([\s\S]*?)(?:(?:^|\n|\s)B[\.\)\:]\s)([\s\S]*?)(?:(?:^|\n|\s)C[\.\)\:]\s)([\s\S]*?)(?:(?:^|\n|\s)D[\.\)\:]\s)([\s\S]*)$/i;
                    const match = optionsPart.match(optRegex);
                    if (match) {
                        const cleanD = match[4].replace(new RegExp(`(?:\\n|\\s)(?:Lời giải|Đáp án|Giải thích)[\\:\\.].*`, 'si'), '').trim();
                        // Preserve existing question ID if possible, otherwise generate new
                        const existingId = newQuestions[idx] ? newQuestions[idx].id : (Date.now().toString() + Math.random());
                        
                        parsedQuestions.push({ 
                            id: existingId, 
                            text: qText.trim(), 
                            options: [match[1].trim(), match[2].trim(), match[3].trim(), cleanD], 
                            correctIndex: answerMap[idx + 1] !== undefined ? answerMap[idx + 1] : 0,
                            // Preserve image if existing, FIX: ensure it is null if undefined
                            image: newQuestions[idx]?.image || null,
                            explanation: explanationMap[idx + 1] || '',
                            explanationImage: newQuestions[idx]?.explanationImage || null
                        });
                    }
                }
            });
            if (parsedQuestions.length === 0) { alert("Không nhận diện được."); return; }
            setNewQuestions(parsedQuestions); 
            switchToManualMode(); 
            alert(`Đã cập nhật ${parsedQuestions.length} câu hỏi.`);
        } catch (e) { alert("Lỗi phân tích."); }
    };

    const handlePdfParse = () => {
        if (!newPdfUrl.trim()) { alert("Vui lòng nhập link PDF đề thi."); return; }
        if (newPdfQuestionCount <= 0) { alert("Vui lòng nhập số câu hỏi hợp lệ."); return; }

        try {
            const answerMap: Record<number, number> = {};
            if (newPdfAnswers.trim()) {
                const answerRegex = /(\d+)[\.\s\t:\-\)]+([A-D])/gi;
                let match; 
                while ((match = answerRegex.exec(newPdfAnswers)) !== null) { 
                    answerMap[parseInt(match[1])] = ['A', 'B', 'C', 'D'].indexOf(match[2].toUpperCase()); 
                }
            }

            const parsedQuestions: Question[] = [];
            for (let i = 0; i < newPdfQuestionCount; i++) {
                const existingId = newQuestions[i] ? newQuestions[i].id : (Date.now().toString() + Math.random());
                parsedQuestions.push({
                    id: existingId,
                    text: '', // Empty text for PDF mode
                    options: ['A', 'B', 'C', 'D'], // Just A, B, C, D labels
                    correctIndex: answerMap[i + 1] !== undefined ? answerMap[i + 1] : 0,
                    image: null,
                    explanation: '',
                    explanationImage: null
                });
            }

            setNewQuestions(parsedQuestions);
            setNewIsPdfMode(true);
            alert(`Đã tạo ${parsedQuestions.length} câu hỏi cho chế độ PDF.`);
        } catch (e) { alert("Lỗi phân tích đáp án."); }
    };

    const saveQuiz = async () => {
        if (!newQuizTitle.trim()) return alert("Vui lòng nhập tên đề thi");
        if (newQuestions.length === 0) return alert("Đề thi phải có ít nhất 1 câu hỏi");

        const schedulesPayload: Record<string, number> = {};
        const deadlinesPayload: Record<string, number> = {};

        // Parse Start Times
        Object.entries(newClassSchedules).forEach(([cId, val]) => {
            if(val && newAssignedClasses.includes(cId)) {
                schedulesPayload[cId] = new Date(val as string).getTime();
            }
        });

        // Parse End Times
        Object.entries(newClassDeadlines).forEach(([cId, val]) => {
            if(val && newAssignedClasses.includes(cId)) {
                deadlinesPayload[cId] = new Date(val as string).getTime();
            }
        });

        // Validation: Start < End
        for (const cId of newAssignedClasses) {
            const start = schedulesPayload[cId];
            const end = deadlinesPayload[cId];
            if (start && end && start >= end) {
                return alert(`Lỗi cài đặt thời gian cho lớp: ${classes.find(c=>c.id===cId)?.name}.\nThời gian Đóng đề phải sau thời gian Mở đề.`);
            }
        }

        // FIX: Sanitize questions to ensure no 'undefined' values exist
        const sanitizedQuestions = newQuestions.map(q => ({
            ...q,
            image: q.image || null // Convert undefined to null
        }));

        const quizData: any = {
            teacherId: profile.uid,
            title: newQuizTitle,
            timeLimit: newTimeLimit,
            maxScore: newMaxScore,
            isPublic: newIsPublic,
            accessCode: newAccessCode.toUpperCase(),
            allowRetake: newAllowRetake,
            shuffleQuestions: newShuffle,
            showSolutions: newShowSolutions,
            assignedClassIds: newAssignedClasses,
            classSchedules: schedulesPayload,
            classDeadlines: deadlinesPayload, 
            questions: sanitizedQuestions, // Use sanitized array
            createdAt: (quizToEdit && quizToEdit.createdAt) ? quizToEdit.createdAt : Date.now(),
            isPdfMode: newIsPdfMode,
            pdfUrl: newPdfUrl,
            solutionPdfUrl: newSolutionPdfUrl
        };

        try {
            if (quizToEdit) {
                await updateDoc(doc(db, "quizzes", quizToEdit.id), quizData);
                
                // === RECALCULATE STUDENT SCORES ===
                try {
                    const resultsQuery = query(collection(db, "quiz_results"), where("quizId", "==", quizToEdit.id));
                    const resultsSnap = await getDocs(resultsQuery);
                    
                    const updatePromises = resultsSnap.docs.map(async (docSnap) => {
                        const resultData = docSnap.data();
                        const { userAnswers, questionSnapshot, questionOrder } = resultData as any;
                        
                        if (!userAnswers) return; // Skip if old data format
                        
                        let correctCount = 0;
                        const listCorrect: number[] = [];
                        const listWrong: number[] = [];
                        const listSkipped: number[] = [];
                        
                        // Use questionOrder if available to keep the same question numbering
                        const currentOrder = questionOrder ? [...questionOrder] : sanitizedQuestions.map((q: any) => q.id);
                        
                        // If new questions were added, append them to currentOrder so they are evaluated (as skipped)
                        sanitizedQuestions.forEach((q: any) => {
                            if (!currentOrder.includes(q.id)) {
                                currentOrder.push(q.id);
                            }
                        });
                        
                        currentOrder.forEach((qId: string, idx: number) => {
                            const newQ = sanitizedQuestions.find(q => q.id === qId);
                            const qNum = idx + 1;
                            const studentAnswerIndex = userAnswers[qId];
                            
                            if (!newQ) {
                                // Fallback if question was deleted
                                if (studentAnswerIndex === undefined) listSkipped.push(qNum);
                                else listWrong.push(qNum);
                                return;
                            }
                            
                            if (studentAnswerIndex === undefined) {
                                listSkipped.push(qNum);
                                return;
                            }
                            
                            let isCorrect = false;
                            if (questionSnapshot) {
                                // If quiz was shuffled, we must compare the string value the student actually chose
                                // against the string value of the new correct option.
                                const snapQ = questionSnapshot.find((sq: any) => sq.id === qId);
                                if (snapQ && snapQ.options && snapQ.options[studentAnswerIndex] !== undefined) {
                                    const selectedString = snapQ.options[studentAnswerIndex];
                                    const currentCorrectString = newQ.options[newQ.correctIndex];
                                    isCorrect = (selectedString === currentCorrectString);
                                } else {
                                    isCorrect = (studentAnswerIndex === newQ.correctIndex);
                                }
                            } else {
                                // Not shuffled or old data format
                                isCorrect = (studentAnswerIndex === newQ.correctIndex);
                            }
                            
                            if (isCorrect) {
                                correctCount++;
                                listCorrect.push(qNum);
                            } else {
                                listWrong.push(qNum);
                            }
                        });
                        
                        const newScore = (correctCount / sanitizedQuestions.length) * newMaxScore;
                        
                        // Update questionSnapshot so that Review UI shows correct colors/checks
                        let updatedSnapshot: any[] | undefined = undefined;
                        if (questionSnapshot) {
                            updatedSnapshot = currentOrder.map((qId: string) => {
                                const oldSnapQ = questionSnapshot.find((sq: any) => sq.id === qId);
                                const newQ = sanitizedQuestions.find((q: any) => q.id === qId);
                                
                                if (!newQ) return oldSnapQ;
                                if (!oldSnapQ) return newQ;
                                
                                const newCorrectString = newQ.options[newQ.correctIndex];
                                const indexInOld = oldSnapQ.options.indexOf(newCorrectString);
                                
                                let mergedOptions = [...oldSnapQ.options];
                                let newCorrectIndexForSnap = oldSnapQ.correctIndex;
                                
                                if (indexInOld !== -1) {
                                    newCorrectIndexForSnap = indexInOld;
                                } else {
                                    // if option text changed significantly
                                    mergedOptions = [...newQ.options];
                                    newCorrectIndexForSnap = newQ.correctIndex;
                                }
                                
                                return {
                                    ...newQ, 
                                    options: mergedOptions,
                                    correctIndex: newCorrectIndexForSnap
                                };
                            }).filter(Boolean);
                        }

                        const updateData: any = {
                            score: newScore,
                            maxScore: newMaxScore,
                            correctCount: correctCount,
                            totalQuestions: sanitizedQuestions.length,
                            detailStats: {
                                correct: listCorrect,
                                wrong: listWrong,
                                skipped: listSkipped
                            }
                        };
                        
                        if (updatedSnapshot) {
                            updateData.questionSnapshot = updatedSnapshot;
                        }
                        
                        return updateDoc(docSnap.ref, updateData);
                    });
                    
                    await Promise.all(updatePromises);
                } catch (calcError) {
                    console.error("Lỗi khi cập nhật lại điểm học sinh:", calcError);
                }
                // ==================================
            } else {
                await addDoc(collection(db, "quizzes"), { ...quizData, createdAt: Date.now() });
            }
            alert("Lưu thành công!");
            onSaveSuccess();
        } catch (e: any) {
            console.error(e);
            alert("Lỗi lưu: " + e.message);
        }
    };

    const updateQuestion = (index: number, field: keyof Question, value: any) => {
        const updated = [...newQuestions]; 
        updated[index] = { ...updated[index], [field]: value }; 
        setNewQuestions(updated);
    };

    return (
        <div className="max-w-4xl mx-auto" onPaste={handlePasteEvent}>
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-bold text-gray-800">{quizToEdit ? 'Sửa Đề Thi' : 'Tạo Đề Mới'}</h2>
                <button onClick={onCancel} className="text-gray-500 hover:bg-gray-100 px-4 py-2 rounded">Hủy</button>
            </div>

            <div className="bg-gray-50 p-6 rounded-xl border border-gray-200 mb-8 grid md:grid-cols-2 gap-6">
                <div className="col-span-2">
                    <label className="block font-bold text-gray-700 mb-1">Tên Đề Thi</label>
                    <input className="w-full p-3 border border-gray-300 rounded-lg bg-white text-gray-900" placeholder="VD: Kiểm tra 15 phút" value={newQuizTitle} onChange={e => setNewQuizTitle(e.target.value)}/>
                </div>
                <div>
                    <label className="block font-bold text-gray-700 mb-1">Thời gian (phút)</label>
                    <input type="number" className="w-full p-3 border border-gray-300 rounded-lg bg-white text-gray-900" placeholder="0 = Không giới hạn" value={newTimeLimit} onChange={e => setNewTimeLimit(Number(e.target.value))}/>
                </div>
                <div>
                    <label className="block font-bold text-gray-700 mb-1">Thang điểm</label>
                    <input type="number" className="w-full p-3 border border-gray-300 rounded-lg bg-white text-gray-900" value={newMaxScore} onChange={e => setNewMaxScore(Number(e.target.value))}/>
                </div>
                
                <div className="col-span-2 border-t pt-4 grid md:grid-cols-2 gap-4">
                    <div className="p-4 border rounded-lg bg-white shadow-sm">
                        <label className="flex items-center gap-2 font-bold text-gray-800 cursor-pointer mb-2">
                            <input type="checkbox" checked={newIsPublic} onChange={e => setNewIsPublic(e.target.checked)} className="w-5 h-5 accent-brand-600"/>
                            <span>Cho phép truy cập bằng Mã Giáo Viên (Free Mode)</span>
                        </label>
                        {newIsPublic && (
                            <div className="ml-7 mt-2">
                                <label className="block text-xs font-bold text-gray-600 mb-1">Mã phụ (Tùy chọn)</label>
                                <div className="flex items-center">
                                    <span className="bg-gray-200 px-3 py-2 border border-r-0 border-gray-300 rounded-l text-gray-600 font-mono font-bold">{profile.teacherCode}</span>
                                    {/* FIX: CSS for Input - White background, dark text */}
                                    <input 
                                        className="flex-1 p-2 border border-gray-300 rounded-r bg-white text-gray-900 focus:ring-2 focus:ring-brand-500 outline-none" 
                                        placeholder="TEST01" 
                                        value={newAccessCode} 
                                        onChange={e => setNewAccessCode(e.target.value)} 
                                    />
                                </div>
                                <p className="text-xs text-gray-400 mt-1">Học sinh sẽ nhập: {profile.teacherCode}{newAccessCode || '...'}</p>
                            </div>
                        )}
                    </div>
                    
                    <div className="space-y-3">
                        <label className="flex items-center gap-2 font-bold text-gray-800 cursor-pointer p-3 border rounded-lg bg-white hover:bg-gray-50">
                            <input type="checkbox" checked={newAllowRetake} onChange={e => setNewAllowRetake(e.target.checked)} className="w-5 h-5 accent-brand-600"/>
                            <span>Cho phép làm lại nhiều lần?</span>
                        </label>

                        <label className="flex items-center gap-2 font-bold text-purple-800 cursor-pointer p-3 border border-purple-200 rounded-lg bg-purple-50 hover:bg-purple-100">
                            <input type="checkbox" checked={newShuffle} onChange={e => setNewShuffle(e.target.checked)} className="w-5 h-5 accent-purple-600"/>
                            <span>Trộn đề (Shuffle Mode)</span>
                        </label>
                        
                        <label className="flex items-center gap-2 font-bold text-green-800 cursor-pointer p-3 border border-green-200 rounded-lg bg-green-50 hover:bg-green-100">
                            <input type="checkbox" checked={newShowSolutions} onChange={e => setNewShowSolutions(e.target.checked)} className="w-5 h-5 accent-green-600"/>
                            <span>Hiện lời giải sau khi nộp bài</span>
                        </label>
                    </div>
                </div>
                
                <div className="col-span-2">
                    <label className="block font-bold text-gray-700 mb-2">Giao cho lớp (Lưu điểm) & Hẹn giờ:</label>
                    <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar border border-gray-200 rounded-lg p-2 bg-white">
                        {classes.map(c => {
                            const isChecked = newAssignedClasses.includes(c.id);
                            return (
                                <div key={c.id} className={`flex flex-col gap-2 p-3 rounded-lg transition border ${isChecked ? 'bg-brand-50 border-brand-200' : 'hover:bg-gray-50 border-transparent'}`}>
                                    <label className="flex items-center cursor-pointer">
                                        <input 
                                            type="checkbox" 
                                            className="w-5 h-5 accent-brand-600 mr-2" 
                                            checked={isChecked} 
                                            onChange={() => {
                                                setNewAssignedClasses(prev => 
                                                    prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]
                                                );
                                            }}
                                        />
                                        <span className={`font-bold ${isChecked ? 'text-brand-700' : 'text-gray-600'}`}>{c.name}</span>
                                    </label>
                                    
                                    {isChecked && (
                                        <div className="flex flex-col md:flex-row gap-3 ml-7 animate-[fadeIn_0.3s_ease-out]">
                                            {/* Open Time */}
                                            <div className="flex flex-col">
                                                <label className="text-xs font-bold text-gray-500 mb-1 flex items-center">
                                                    <CalendarClock className="w-3 h-3 mr-1"/> Mở lúc (Start)
                                                </label>
                                                <input 
                                                    type="datetime-local" 
                                                    className="p-1.5 border border-green-300 rounded text-xs bg-white text-gray-900 focus:ring-1 focus:ring-green-500"
                                                    value={newClassSchedules[c.id] || ''}
                                                    onChange={(e) => setNewClassSchedules(prev => ({...prev, [c.id]: e.target.value}))}
                                                />
                                            </div>

                                            {/* Close Time (Deadline) */}
                                            <div className="flex flex-col">
                                                <label className="text-xs font-bold text-gray-500 mb-1 flex items-center">
                                                    <CalendarOff className="w-3 h-3 mr-1"/> Đóng lúc (Close)
                                                </label>
                                                <input 
                                                    type="datetime-local" 
                                                    className="p-1.5 border border-red-300 rounded text-xs bg-white text-gray-900 focus:ring-1 focus:ring-red-500"
                                                    value={newClassDeadlines[c.id] || ''}
                                                    onChange={(e) => setNewClassDeadlines(prev => ({...prev, [c.id]: e.target.value}))}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {classes.length === 0 && <div className="text-sm text-gray-400 italic p-2">Chưa có lớp nào. Hãy tạo lớp trước.</div>}
                    </div>
                </div>
            </div>

            <div className="flex gap-2 mb-6">
                <button onClick={switchToManualMode} className={`px-4 py-2 rounded text-sm font-bold ${importMode === 'manual' ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-600'}`}>Thủ công</button>
                <button onClick={switchToBulkMode} className={`px-4 py-2 rounded text-sm font-bold ${importMode === 'bulk' ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-600'}`}>Nhập nhanh (Text)</button>
                <button onClick={() => setImportMode('pdf')} className={`px-4 py-2 rounded text-sm font-bold ${importMode === 'pdf' ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-600'}`}>Nhập từ link PDF</button>
            </div>

            {importMode === 'bulk' ? (
                <div className="bg-blue-50 p-6 rounded-xl border border-blue-100">
                        <textarea 
                        className="w-full h-64 p-3 border border-gray-300 rounded mb-4 bg-white text-gray-900" 
                        placeholder={'Câu 1: Nội dung câu hỏi...\nA. Đáp án A\nB. Đáp án B\nC. Đáp án C\nD. Đáp án D\n\nCâu 2: ...'} 
                        value={bulkContent} 
                        onChange={e => setBulkContent(e.target.value)}
                        />
                        <textarea 
                        className="w-full h-20 p-3 border border-gray-300 rounded mb-4 bg-white text-gray-900" 
                        placeholder="Đáp án: 1.A 2.B..." 
                        value={bulkAnswers} 
                        onChange={e => setBulkAnswers(e.target.value)}
                        />
                        <textarea 
                        className="w-full h-32 p-3 border border-gray-300 rounded mb-4 bg-white text-gray-900" 
                        placeholder="Lời giải (Tùy chọn):\nCâu 1:\n$x=0$ và $x=2$.\nCâu 2:\n$x \ne 5$." 
                        value={bulkExplanations} 
                        onChange={e => setBulkExplanations(e.target.value)}
                        />
                        <button onClick={handleBulkParse} className="w-full bg-brand-600 text-white font-bold py-3 rounded">Cập nhật câu hỏi từ văn bản</button>
                </div>
            ) : importMode === 'pdf' ? (
                <div className="bg-orange-50 p-6 rounded-xl border border-orange-100">
                    <div className="mb-4">
                        <label className="block font-bold text-gray-700 mb-1">Link PDF Đề Thi (Google Drive, OneDrive...)</label>
                        <input 
                            className="w-full p-3 border border-gray-300 rounded bg-white text-gray-900" 
                            placeholder="VD: https://drive.google.com/file/d/.../view" 
                            value={newPdfUrl} 
                            onChange={e => setNewPdfUrl(e.target.value)}
                        />
                        <p className="text-xs text-gray-500 mt-1">Lưu ý: Link phải được chia sẻ công khai (Bất kỳ ai có liên kết đều có thể xem).</p>
                        <p className="text-xs text-gray-500 mt-1">* Để chống tải xuống/copy, hãy vào cài đặt chia sẻ của Google Drive và tắt quyền "Người xem có thể tải xuống, in và sao chép".</p>
                    </div>
                    <div className="mb-4">
                        <label className="block font-bold text-gray-700 mb-1">Số lượng câu hỏi</label>
                        <input 
                            type="number"
                            className="w-full p-3 border border-gray-300 rounded bg-white text-gray-900" 
                            placeholder="VD: 40" 
                            value={newPdfQuestionCount || ''} 
                            onChange={e => setNewPdfQuestionCount(Number(e.target.value))}
                        />
                    </div>
                    <div className="mb-4">
                        <label className="block font-bold text-gray-700 mb-1">Nhập nhanh đáp án</label>
                        <textarea 
                            className="w-full h-20 p-3 border border-gray-300 rounded bg-white text-gray-900" 
                            placeholder="VD: 1.A 2.B 3.C..." 
                            value={newPdfAnswers} 
                            onChange={e => setNewPdfAnswers(e.target.value)}
                        />
                    </div>
                    <div className="mb-6">
                        <label className="block font-bold text-gray-700 mb-1">Link PDF Lời giải chi tiết (Tùy chọn)</label>
                        <input 
                            className="w-full p-3 border border-gray-300 rounded bg-white text-gray-900" 
                            placeholder="VD: https://drive.google.com/file/d/.../view" 
                            value={newSolutionPdfUrl} 
                            onChange={e => setNewSolutionPdfUrl(e.target.value)}
                        />
                    </div>
                    <button onClick={handlePdfParse} className="w-full bg-brand-600 text-white font-bold py-3 rounded mb-6">Tạo danh sách câu hỏi</button>
                    
                    {newQuestions.length > 0 && newIsPdfMode && (
                        <div className="mt-6 border-t border-orange-200 pt-6">
                            <h3 className="font-bold text-lg mb-4 text-gray-800">Kiểm tra đáp án ({newQuestions.length} câu)</h3>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                {newQuestions.map((q, idx) => (
                                    <div key={q.id} className="flex items-center justify-between bg-white p-2 rounded border border-gray-200">
                                        <span className="font-bold text-gray-600 w-8">Câu {idx + 1}</span>
                                        <div className="flex gap-1">
                                            {['A', 'B', 'C', 'D'].map((opt, oIdx) => (
                                                <button
                                                    key={oIdx}
                                                    onClick={() => updateQuestion(idx, 'correctIndex', oIdx)}
                                                    className={`w-8 h-8 rounded font-bold text-sm flex items-center justify-center transition-colors ${q.correctIndex === oIdx ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                                                >
                                                    {opt}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-6">
                    {newQuestions.map((q, idx) => (
                        <div key={q.id} className="border p-6 rounded-xl bg-white shadow-sm relative group">
                            <div className="flex justify-between mb-4">
                                <span className="font-bold bg-gray-100 px-2 py-1 rounded">Câu {idx+1}</span>
                                <div className="flex gap-2">
                                    <button 
                                        onClick={() => pasteImageFromClipboard(idx, 'question')} 
                                        className="flex items-center px-3 py-1 text-sm bg-purple-100 text-purple-700 rounded hover:bg-purple-200 border border-purple-200 font-medium" 
                                        title="Dán ảnh từ Clipboard"
                                    >
                                        <ClipboardPaste className="w-4 h-4 mr-1"/> Dán ảnh đề
                                    </button>
                                    <button onClick={() => { const n = [...newQuestions]; n.splice(idx,1); setNewQuestions(n);}} className="p-2 text-red-600 bg-red-50 rounded"><Trash2 className="w-4 h-4"/></button>
                                </div>
                            </div>
                            <div className="flex gap-4 mb-4">
                                <textarea className="flex-1 p-3 border border-gray-300 rounded bg-white text-gray-900" rows={3} value={q.text} onChange={e => updateQuestion(idx, 'text', e.target.value)} placeholder="Nội dung câu hỏi..."/>
                                {q.image && <div className="w-32 h-32 border rounded relative"><img src={q.image} className="w-full h-full object-contain"/><button onClick={() => updateQuestion(idx, 'image', null)} className="absolute top-1 right-1 bg-white rounded-full text-red-600"><X className="w-4 h-4"/></button></div>}
                            </div>
                            <div className="grid grid-cols-2 gap-3 mb-4">
                                {q.options.map((opt, oIdx) => (
                                    <div key={oIdx} className="flex items-center border border-gray-300 p-2 rounded focus-within:ring-1 ring-brand-500 bg-white">
                                        <input type="radio" checked={q.correctIndex === oIdx} onChange={() => updateQuestion(idx, 'correctIndex', oIdx)} className="mr-2"/>
                                        <span className="font-bold text-gray-400 mr-2">{String.fromCharCode(65+oIdx)}.</span>
                                        <input className="flex-1 outline-none bg-transparent text-gray-900" value={opt} onChange={e => { const updated = [...newQuestions]; updated[idx].options[oIdx] = e.target.value; setNewQuestions(updated); }}/>
                                    </div>
                                ))}
                            </div>
                            <div className="border-t pt-4 mt-4">
                                <div className="flex justify-between mb-2">
                                    <span className="font-bold text-gray-700 text-sm">Lời giải (Tùy chọn)</span>
                                    <button 
                                        onClick={() => pasteImageFromClipboard(idx, 'explanation')} 
                                        className="flex items-center px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 border border-green-200 font-medium" 
                                    >
                                        <ClipboardPaste className="w-3 h-3 mr-1"/> Dán ảnh lời giải
                                    </button>
                                </div>
                                <div className="flex gap-4">
                                    <textarea className="flex-1 p-3 border border-gray-300 rounded bg-white text-gray-900" rows={2} value={q.explanation || ''} onChange={e => updateQuestion(idx, 'explanation', e.target.value)} placeholder="Nội dung lời giải..."/>
                                    {q.explanationImage && <div className="w-32 h-32 border rounded relative"><img src={q.explanationImage} className="w-full h-full object-contain"/><button onClick={() => updateQuestion(idx, 'explanationImage', null)} className="absolute top-1 right-1 bg-white rounded-full text-red-600"><X className="w-4 h-4"/></button></div>}
                                </div>
                            </div>
                        </div>
                    ))}
                    <button onClick={() => setNewQuestions([...newQuestions, {id: Date.now().toString(), text:'', options:['','','',''], correctIndex:0}])} className="w-full py-4 border-2 border-dashed border-gray-300 rounded-xl font-bold text-gray-500 hover:border-brand-500 hover:text-brand-600">+ Thêm câu hỏi</button>
                </div>
            )}
            
            <div className="sticky bottom-0 bg-white p-4 border-t mt-8 shadow-lg z-10 flex justify-end">
                <button onClick={saveQuiz} className="bg-brand-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-brand-700 shadow-lg flex items-center"><Save className="w-5 h-5 mr-2"/> Lưu Đề Thi</button>
            </div>

            {/* PASTE MODAL FALLBACK */}
            {pastingForIndex !== null && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[200]" onClick={() => setPastingForIndex(null)}>
                    <div 
                      className="bg-white p-8 rounded-xl max-w-lg w-full text-center"
                      onClick={e => e.stopPropagation()} 
                    >
                        <h3 className="text-xl font-bold mb-4">Dán ảnh (Ctrl+V)</h3>
                        <p className="text-sm text-red-600 mb-4">Trình duyệt chặn dán trực tiếp. Vui lòng click vào ô dưới và nhấn Ctrl+V.</p>
                        <div 
                          ref={el => { if(el) el.focus(); }}
                          onPaste={handlePasteEvent} 
                          tabIndex={0} 
                          className="h-32 border-2 border-dashed border-purple-300 bg-purple-50 rounded flex items-center justify-center mb-4 focus:bg-purple-100 outline-none cursor-text select-none"
                        >
                          Click vào đây & Nhấn Ctrl+V
                        </div>
                        <button onClick={() => setPastingForIndex(null)} className="text-gray-500 hover:text-gray-700">Hủy</button>
                    </div>
                </div>
            )}
        </div>
    );
};
