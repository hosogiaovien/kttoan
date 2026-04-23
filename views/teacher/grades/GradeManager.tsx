
import React, { useState, useEffect, useMemo } from 'react';
import { collection, deleteDoc, doc, query, where, getDocs, getDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../../firebase';
import { Quiz, ClassRoom, QuizResult, Question, StudentAccount } from '../../../types';
import { Download, Eye, Trash2, Eraser, AlertTriangle, PieChart, Users, CheckCircle2, XCircle, BarChart3, ListX } from 'lucide-react';

interface GradeManagerProps {
  quizzes: Quiz[];
  classes: ClassRoom[];
  onReview: (r: QuizResult) => void;
}

export const GradeManager: React.FC<GradeManagerProps> = ({ quizzes, classes, onReview }) => {
    const [gradeClassFilter, setGradeClassFilter] = useState('all');
    const [gradeQuizFilter, setGradeQuizFilter] = useState('all');
    
    // State dữ liệu
    const [gradeResults, setGradeResults] = useState<QuizResult[]>([]);
    const [classStudents, setClassStudents] = useState<StudentAccount[]>([]); // Danh sách toàn bộ HS trong lớp chọn
    
    const [gradeLoading, setGradeLoading] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);

    // STATE CHO MODAL XÓA
    const [resultToDelete, setResultToDelete] = useState<QuizResult | null>(null);
    const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);

    // STATE CHO MODAL XEM DANH SÁCH CHƯA LÀM
    const [showUnsubmittedModal, setShowUnsubmittedModal] = useState(false);

    useEffect(() => {
        fetchGradeResults();
        fetchClassStudents();
    }, [gradeClassFilter, gradeQuizFilter]);

    const fetchClassStudents = async () => {
        if (gradeClassFilter === 'all') {
            setClassStudents([]);
            return;
        }
        try {
            const q = query(collection(db, "students"), where("classId", "==", gradeClassFilter));
            const snap = await getDocs(q);
            const list: StudentAccount[] = [];
            snap.forEach(d => list.push({ id: d.id, ...d.data() } as StudentAccount));
            list.sort((a,b) => (a.order || 999) - (b.order || 999)); // Xếp theo STT
            setClassStudents(list);
        } catch (e) { console.error(e); }
    };

    const fetchGradeResults = async () => {
        setGradeLoading(true);
        try {
            let constraints = [];
            if (gradeClassFilter === 'all' && gradeQuizFilter === 'all') {
                setGradeResults([]);
                return;
            }

            if (gradeClassFilter !== 'all') constraints.push(where("classId", "==", gradeClassFilter));
            if (gradeQuizFilter !== 'all') constraints.push(where("quizId", "==", gradeQuizFilter));
            
            const q = query(collection(db, "quiz_results"), ...constraints);
            const snap = await getDocs(q);
            
            const list: QuizResult[] = [];
            snap.forEach(d => list.push({ id: d.id, ...d.data() } as QuizResult));
            list.sort((a,b) => b.timestamp - a.timestamp); // Mới nhất lên đầu
            setGradeResults(list);
        } catch(e) { console.error(e); } 
        finally { setGradeLoading(false); }
    };

    // --- TÍNH TOÁN THỐNG KÊ ---
    const stats = useMemo(() => {
        if (gradeClassFilter === 'all' || gradeQuizFilter === 'all' || classStudents.length === 0) return null;

        // 1. Lọc kết quả tốt nhất của mỗi học sinh (nếu làm nhiều lần)
        const bestResultsMap: Record<string, number> = {}; // studentId -> maxScore
        const submittedStudentIds = new Set<string>();

        gradeResults.forEach(r => {
            if (r.quizId !== gradeQuizFilter) return; // Double check
            submittedStudentIds.add(r.studentId);
            if (bestResultsMap[r.studentId] === undefined || r.score > bestResultsMap[r.studentId]) {
                bestResultsMap[r.studentId] = r.score;
            }
        });

        const totalStudents = classStudents.length;
        const submittedCount = submittedStudentIds.size;
        const notSubmittedCount = totalStudents - submittedCount;

        // Danh sách chưa làm
        const unsubmittedStudents = classStudents.filter(s => !submittedStudentIds.has(s.id));

        // Phân phối điểm (dựa trên điểm cao nhất)
        let gioio = 0, kha = 0, tb = 0, yeu = 0, kem = 0;
        let trenTB = 0, duoiTB = 0;

        Object.values(bestResultsMap).forEach(score => {
            if (score >= 8.0) gioio++;
            else if (score >= 6.5) kha++;
            else if (score >= 5.0) tb++;
            else if (score >= 3.5) yeu++;
            else kem++;

            if (score >= 5.0) trenTB++;
            else duoiTB++;
        });

        const percent = (val: number) => totalStudents > 0 ? ((val / totalStudents) * 100).toFixed(1) : "0";
        const percentSub = (val: number) => submittedCount > 0 ? ((val / submittedCount) * 100).toFixed(1) : "0";

        return {
            total: totalStudents,
            submitted: submittedCount,
            notSubmitted: notSubmittedCount,
            unsubmittedStudents,
            gioio, kha, tb, yeu, kem,
            trenTB, duoiTB,
            percent, percentSub
        };
    }, [gradeResults, classStudents, gradeClassFilter, gradeQuizFilter]);

    // --- THỰC HIỆN XÓA 1 KẾT QUẢ ---
    const executeDeleteResult = async () => {
        if (!resultToDelete) return;
        setIsProcessing(true);
        try {
            await deleteDoc(doc(db, "quiz_results", resultToDelete.id));
            setGradeResults(prev => prev.filter(r => r.id !== resultToDelete.id));
            setResultToDelete(null);
        } catch (error: any) {
            alert("Lỗi xóa: " + error.message);
            fetchGradeResults();
        } finally {
            setIsProcessing(false);
        }
    };

    // --- THỰC HIỆN XÓA TẤT CẢ ---
    const executeDeleteAll = async () => {
        if (gradeClassFilter === 'all' || gradeQuizFilter === 'all') return;
        setIsProcessing(true);
        try {
            const q = query(
                collection(db, "quiz_results"), 
                where("classId", "==", gradeClassFilter),
                where("quizId", "==", gradeQuizFilter)
            );
            const snapshot = await getDocs(q);
            if (snapshot.empty) {
                alert("Không có dữ liệu nào để xóa.");
                setShowDeleteAllModal(false);
                setIsProcessing(false);
                return;
            }
            const CHUNK_SIZE = 400;
            const chunks = [];
            const docs = snapshot.docs;
            for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
                chunks.push(docs.slice(i, i + CHUNK_SIZE));
            }
            for (const chunk of chunks) {
                const batch = writeBatch(db);
                chunk.forEach(doc => batch.delete(doc.ref));
                await batch.commit();
            }
            setGradeResults([]); 
            setShowDeleteAllModal(false);
            alert("Đã xóa sạch kết quả thành công!");
        } catch (e: any) {
            alert("Lỗi xóa hàng loạt: " + e.message);
            fetchGradeResults();
        } finally {
            setIsProcessing(false);
        }
    };

    // --- XUẤT CSV ---
    const exportGradebookToCSV = async () => {
        if (gradeClassFilter === 'all' || gradeQuizFilter === 'all') {
            alert("Vui lòng chọn 1 Lớp và 1 Đề thi để xuất báo cáo.");
            return;
        }

        setIsProcessing(true);
        try {
            const quizRef = doc(db, "quizzes", gradeQuizFilter);
            const quizSnap = await getDoc(quizRef);
            if (!quizSnap.exists()) throw new Error("Không tìm thấy đề thi.");
            const quizData = quizSnap.data() as Quiz;

            // Dùng classStudents đã fetch sẵn
            const currentClassStudents = [...classStudents]; 

            // Logic lọc điểm cao nhất từ gradeResults hiện tại
            const bestResultByStudentId: Record<string, QuizResult> = {};
            gradeResults.forEach(r => {
                const existing = bestResultByStudentId[r.studentId];
                if (!existing || r.score > existing.score || (r.score === existing.score && r.timestamp > existing.timestamp)) {
                    bestResultByStudentId[r.studentId] = r;
                }
            });

            const headers = [
                "STT", "Họ và Tên", "User ID", "ĐIỂM CAO NHẤT", "Số lần thi", 
                "Mã Đề", "Ngày nộp", "Thời gian làm", "SỐ LẦN GIAN LẬN",
                "Số câu đúng", "Chi tiết ĐÚNG", "Chi tiết SAI", "Chi tiết BỎ TRỐNG"
            ];

            const rows = currentClassStudents.map((st, index) => {
                const res = bestResultByStudentId[st.id];
                const stt = st.order || (index + 1);
                
                let attemptCount = 0;
                gradeResults.forEach(d => { if(d.studentId === st.id) attemptCount++; });

                if (!res) {
                    return [`"${stt}"`, `"${st.fullName}"`, `"${st.username}"`, "", "0", "", "", "", "0", "", "", "", ""];
                }

                const timestampStr = new Date(res.timestamp).toLocaleString('vi-VN'); 
                const durationStr = res.duration ? `${Math.floor(res.duration / 60)}p${res.duration % 60}s` : "";

                let correctStr = "";
                let wrongStr = "";
                let skippedStr = "";

                let questionsToCheck: Question[] = [];
                if (res.questionSnapshot && res.questionSnapshot.length > 0) {
                    questionsToCheck = res.questionSnapshot;
                } else if (res.questionOrder && res.questionOrder.length > 0) {
                     questionsToCheck = res.questionOrder.map(qId => 
                        quizData.questions.find(q => q.id === qId) || quizData.questions[0]
                     );
                } else {
                    questionsToCheck = quizData.questions;
                }

                questionsToCheck.forEach((q, idx) => {
                    const qNum = idx + 1;
                    const qId = q.id;
                    const userIdx = (res.userAnswers && res.userAnswers[qId] !== undefined) ? res.userAnswers[qId] : undefined;

                    if (userIdx === undefined) {
                        skippedStr += `${qNum}, `;
                    } else {
                        const char = String.fromCharCode(65 + userIdx);
                        const displayStr = `${qNum}.${char}`;
                        if (userIdx === q.correctIndex) {
                            correctStr += `${displayStr}, `;
                        } else {
                            wrongStr += `${displayStr}, `;
                        }
                    }
                });

                const clean = (s: string) => s.endsWith(', ') ? s.slice(0, -2) : s;

                return [
                    `"${stt}"`,
                    `"${st.fullName}"`,
                    `"${st.username}"`,
                    `"${res.score}"`, 
                    `"${attemptCount}"`, 
                    `"${res.quizVariant || 'Gốc'}"`,
                    `"${timestampStr}"`,
                    `"${durationStr}"`,
                    `"${res.violationCount || 0}"`, // EXPORT CHEATING COUNT
                    `"${res.correctCount} / ${res.totalQuestions} câu"`,
                    `"${clean(correctStr)}"`,
                    `"${clean(wrongStr)}"`,
                    `"${clean(skippedStr)}"`
                ];
            });

            const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", `DiemCaoNhat_${quizData.title.substring(0,20)}_${new Date().toISOString().slice(0,10)}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

        } catch (e: any) {
            console.error(e);
            alert("Lỗi xuất file: " + e.message);
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="bg-gray-50 p-6 rounded-xl border border-gray-200 shadow-sm">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                    <div className="md:col-span-4">
                        <label className="block text-sm font-semibold text-gray-600 mb-1">Chọn Lớp</label>
                        <select value={gradeClassFilter} onChange={e => setGradeClassFilter(e.target.value)} className="w-full p-2.5 border rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-brand-500">
                            <option value="all">-- Chọn lớp để xem --</option>
                            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </div>
                    <div className="md:col-span-4">
                        <label className="block text-sm font-semibold text-gray-600 mb-1">Chọn Đề thi</label>
                        <select value={gradeQuizFilter} onChange={e => setGradeQuizFilter(e.target.value)} className="w-full p-2.5 border rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-brand-500">
                            <option value="all">-- Chọn đề thi --</option>
                            {quizzes.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
                        </select>
                    </div>
                    <div className="md:col-span-4 flex gap-2">
                        <button type="button" onClick={exportGradebookToCSV} disabled={isProcessing} className="flex-1 px-4 py-2.5 bg-teal-600 text-white font-bold rounded-lg hover:bg-teal-700 flex items-center justify-center shadow-sm transition transform active:scale-95">
                            {isProcessing ? "..." : <><Download className="w-4 h-4 mr-2"/> Excel</>}
                        </button>
                        
                        {(gradeClassFilter !== 'all' && gradeQuizFilter !== 'all') && (
                            <button 
                                type="button" 
                                onClick={() => setShowDeleteAllModal(true)} 
                                disabled={isProcessing} 
                                className="px-4 py-2.5 bg-red-100 text-red-600 font-bold rounded-lg hover:bg-red-200 border border-red-200 flex items-center justify-center shadow-sm transition" 
                                title="XÓA HẾT BÀI LÀM LỚP NÀY"
                            >
                                <Eraser className="w-5 h-5"/>
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* DASHBOARD THỐNG KÊ (Chỉ hiện khi chọn đủ Lớp & Đề) */}
            {stats && (
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden animate-[fadeIn_0.5s]">
                    <div className="bg-gray-50 border-b border-gray-100 p-4 flex items-center gap-2">
                         <BarChart3 className="w-5 h-5 text-brand-600"/>
                         <h3 className="font-bold text-gray-700 uppercase">Thống Kê Tổng Quan</h3>
                    </div>
                    <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-gray-100">
                        {/* Cột 1: Tình trạng nộp bài */}
                        <div className="space-y-4">
                            <h4 className="font-bold text-gray-500 text-sm uppercase flex items-center"><Users className="w-4 h-4 mr-1"/> Tình trạng nộp bài</h4>
                            <div className="flex items-center justify-between bg-green-50 p-3 rounded-lg border border-green-100">
                                <span className="text-green-700 font-medium">Đã làm</span>
                                <span className="text-xl font-bold text-green-700">{stats.submitted}/{stats.total} <span className="text-xs font-normal">({stats.percent(stats.submitted)}%)</span></span>
                            </div>
                            <div 
                                onClick={() => stats.notSubmitted > 0 && setShowUnsubmittedModal(true)}
                                className={`flex items-center justify-between p-3 rounded-lg border transition ${stats.notSubmitted > 0 ? 'bg-red-50 border-red-100 cursor-pointer hover:bg-red-100 hover:shadow-md group' : 'bg-gray-50 border-gray-100'}`}
                            >
                                <span className={`font-medium ${stats.notSubmitted > 0 ? 'text-red-700' : 'text-gray-500'}`}>Chưa làm</span>
                                <div className="flex items-center">
                                    <span className={`text-xl font-bold ${stats.notSubmitted > 0 ? 'text-red-700' : 'text-gray-500'}`}>{stats.notSubmitted} <span className="text-xs font-normal">({stats.percent(stats.notSubmitted)}%)</span></span>
                                    {stats.notSubmitted > 0 && <Eye className="w-4 h-4 ml-2 text-red-400 group-hover:text-red-600 animate-pulse"/>}
                                </div>
                            </div>
                        </div>

                        {/* Cột 2: Phổ điểm */}
                        <div className="space-y-3 pl-0 md:pl-6 pt-6 md:pt-0">
                             <h4 className="font-bold text-gray-500 text-sm uppercase flex items-center"><PieChart className="w-4 h-4 mr-1"/> Phổ điểm (Trên số đã nộp)</h4>
                             <div className="space-y-2 text-sm">
                                <div className="flex justify-between items-center"><span className="text-green-600 font-bold">Giỏi (≥8)</span> <span>{stats.gioio} <span className="text-gray-400 text-xs">({stats.percentSub(stats.gioio)}%)</span></span></div>
                                <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden"><div className="bg-green-500 h-full" style={{width: `${stats.percentSub(stats.gioio)}%`}}></div></div>
                                
                                <div className="flex justify-between items-center"><span className="text-blue-600 font-bold">Khá (6.5-8)</span> <span>{stats.kha} <span className="text-gray-400 text-xs">({stats.percentSub(stats.kha)}%)</span></span></div>
                                <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden"><div className="bg-blue-500 h-full" style={{width: `${stats.percentSub(stats.kha)}%`}}></div></div>

                                <div className="flex justify-between items-center"><span className="text-gray-600 font-bold">TB (5-6.5)</span> <span>{stats.tb} <span className="text-gray-400 text-xs">({stats.percentSub(stats.tb)}%)</span></span></div>
                                <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden"><div className="bg-gray-500 h-full" style={{width: `${stats.percentSub(stats.tb)}%`}}></div></div>

                                <div className="flex justify-between items-center"><span className="text-orange-600 font-bold">Yếu (3.5-5)</span> <span>{stats.yeu} <span className="text-gray-400 text-xs">({stats.percentSub(stats.yeu)}%)</span></span></div>
                                <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden"><div className="bg-orange-500 h-full" style={{width: `${stats.percentSub(stats.yeu)}%`}}></div></div>

                                <div className="flex justify-between items-center"><span className="text-red-600 font-bold">Kém (&lt;3.5)</span> <span>{stats.kem} <span className="text-gray-400 text-xs">({stats.percentSub(stats.kem)}%)</span></span></div>
                                <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden"><div className="bg-red-500 h-full" style={{width: `${stats.percentSub(stats.kem)}%`}}></div></div>
                             </div>
                        </div>

                        {/* Cột 3: Đạt / Không Đạt */}
                        <div className="space-y-4 pl-0 md:pl-6 pt-6 md:pt-0">
                             <h4 className="font-bold text-gray-500 text-sm uppercase flex items-center"><CheckCircle2 className="w-4 h-4 mr-1"/> Tỉ lệ Đạt (≥5.0)</h4>
                             <div className="flex flex-col items-center justify-center h-full pb-4">
                                <div className="text-center w-full mb-4">
                                    <div className="text-3xl font-black text-brand-600">{stats.percentSub(stats.trenTB)}%</div>
                                    <div className="text-xs text-gray-400 font-bold uppercase">Trên Trung Bình</div>
                                </div>
                                <div className="w-full flex gap-2">
                                     <div className="flex-1 bg-green-50 border border-green-200 p-2 rounded text-center">
                                         <div className="text-xs text-green-800 font-bold">ĐẠT</div>
                                         <div className="text-xl font-bold text-green-600">{stats.trenTB}</div>
                                     </div>
                                     <div className="flex-1 bg-red-50 border border-red-200 p-2 rounded text-center">
                                         <div className="text-xs text-red-800 font-bold">CHƯA ĐẠT</div>
                                         <div className="text-xl font-bold text-red-600">{stats.duoiTB}</div>
                                     </div>
                                </div>
                             </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="overflow-x-auto bg-white rounded-lg border border-gray-200 shadow-sm min-h-[400px]">
                <table className="w-full text-sm">
                    <thead className="bg-gray-100 text-gray-700 font-bold border-b border-gray-200 sticky top-0 z-10">
                        <tr>
                            <th className="p-4 text-left">Học sinh</th>
                            <th className="p-4 text-left">Bài thi</th>
                            <th className="p-4 text-center">Lần thi</th>
                            <th className="p-4 text-center">Điểm số</th>
                            <th className="p-4 text-center">Gian lận</th>
                            <th className="p-4 text-right">Nộp lúc</th>
                            <th className="p-4 text-center">Thao tác</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {gradeLoading ? (
                            <tr><td colSpan={7} className="p-12 text-center text-gray-500">Đang tải dữ liệu...</td></tr>
                        ) : gradeResults.length > 0 ? (
                            gradeResults.map((r) => (
                                <tr key={r.id} className="hover:bg-blue-50/30 transition duration-150 group">
                                    <td className="p-4 font-bold text-gray-800 text-base">{r.studentName}</td>
                                    <td className="p-4 text-gray-600">{r.quizTitle}</td>
                                    <td className="p-4 text-center">
                                        <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded text-xs font-bold">
                                            #{r.attemptNumber || 1}
                                        </span>
                                    </td>
                                    <td className="p-4 text-center">
                                        <span className={`px-3 py-1.5 rounded-lg font-bold text-base ${r.score >= (r.maxScore/2) ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                            {r.score.toFixed(2)}
                                        </span>
                                    </td>
                                    <td className="p-4 text-center">
                                        {r.violationCount && r.violationCount > 0 ? (
                                            <span className="text-red-600 font-bold bg-red-50 px-2 py-1 rounded flex items-center justify-center gap-1 border border-red-100">
                                                <AlertTriangle className="w-3 h-3"/> {r.violationCount}
                                            </span>
                                        ) : <span className="text-green-600 font-medium">0</span>}
                                    </td>
                                    <td className="p-4 text-right font-mono text-gray-500 text-xs">
                                        {new Date(r.timestamp).toLocaleString('vi-VN')}
                                    </td>
                                    <td className="p-4 text-center flex justify-center gap-2">
                                        <button 
                                            type="button"
                                            onClick={() => onReview(r)} 
                                            className="p-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg transition" 
                                            title="Xem chi tiết"
                                        >
                                            <Eye className="w-5 h-5"/>
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); setResultToDelete(r); }} 
                                            className="p-2 bg-red-50 text-red-500 hover:bg-red-100 rounded-lg transition" 
                                            title="Xóa bài này"
                                        >
                                            <Trash2 className="w-5 h-5"/>
                                        </button>
                                    </td>
                                </tr>
                            ))
                        ) : (
                            <tr><td colSpan={7} className="p-16 text-center text-gray-400 italic">
                                {gradeClassFilter === 'all' 
                                    ? "Vui lòng chọn Lớp để xem danh sách." 
                                    : "Chưa có bài làm nào."}
                            </td></tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* MODAL DANH SÁCH CHƯA NỘP BÀI */}
            {showUnsubmittedModal && stats && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white rounded-xl max-w-md w-full shadow-2xl animate-[fadeIn_0.2s_ease-out] flex flex-col max-h-[80vh]">
                        <div className="p-5 border-b flex justify-between items-center bg-red-50 rounded-t-xl">
                            <h3 className="font-bold text-red-700 flex items-center text-lg"><ListX className="w-5 h-5 mr-2"/> Danh sách chưa làm ({stats.notSubmitted})</h3>
                            <button onClick={() => setShowUnsubmittedModal(false)} className="text-gray-400 hover:text-gray-600"><XCircle/></button>
                        </div>
                        <div className="p-0 overflow-y-auto flex-1 custom-scrollbar">
                            {stats.unsubmittedStudents.length > 0 ? (
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-gray-100 text-gray-500 sticky top-0">
                                        <tr>
                                            <th className="p-3 w-12 text-center">STT</th>
                                            <th className="p-3">Họ và Tên</th>
                                            <th className="p-3">Tài khoản</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {stats.unsubmittedStudents.map((s, idx) => (
                                            <tr key={s.id} className="hover:bg-gray-50">
                                                <td className="p-3 text-center text-gray-500">{s.order || idx + 1}</td>
                                                <td className="p-3 font-bold text-gray-800">{s.fullName}</td>
                                                <td className="p-3 text-gray-500 font-mono">{s.username}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <div className="p-8 text-center text-green-600 font-bold">Tất cả học sinh đã làm bài!</div>
                            )}
                        </div>
                        <div className="p-4 border-t text-center bg-gray-50 rounded-b-xl">
                            <button onClick={() => setShowUnsubmittedModal(false)} className="px-6 py-2 bg-gray-200 hover:bg-gray-300 rounded-lg font-bold text-gray-700 transition">Đóng</button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL XÓA 1 KẾT QUẢ */}
            {resultToDelete && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white p-8 rounded-xl max-w-sm w-full text-center shadow-2xl animate-[bounce_0.2s_ease-out]">
                        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4"/>
                        <h3 className="font-bold text-xl mb-2 text-red-600">Xóa bài làm này?</h3>
                        <div className="text-gray-600 mb-2 font-bold">{resultToDelete.studentName}</div>
                        <div className="text-sm bg-gray-100 p-2 rounded mb-4">
                            Lần thi: #{resultToDelete.attemptNumber || 1} • Điểm: {resultToDelete.score}
                        </div>
                        <div className="flex gap-3">
                            <button 
                                onClick={() => setResultToDelete(null)} 
                                disabled={isProcessing} 
                                className="flex-1 py-3 bg-gray-100 font-bold rounded-lg text-gray-700 hover:bg-gray-200"
                            >
                                Hủy
                            </button>
                            <button 
                                onClick={executeDeleteResult} 
                                disabled={isProcessing} 
                                className="flex-1 py-3 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 shadow-lg"
                            >
                                {isProcessing ? "Đang xóa..." : "Xóa Ngay"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL XÓA HẾT */}
            {showDeleteAllModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white p-8 rounded-xl max-w-md w-full text-center shadow-2xl border-2 border-red-100 animate-[bounce_0.2s_ease-out]">
                        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Eraser className="w-8 h-8 text-red-600"/>
                        </div>
                        <h3 className="font-bold text-2xl mb-2 text-red-700">XÓA SẠCH KẾT QUẢ?</h3>
                        <p className="text-gray-600 mb-6">
                            Bạn đang yêu cầu xóa toàn bộ <b>{gradeResults.length}</b> bài làm đang hiển thị của lớp này.<br/>
                            Hành động này <b className="text-red-600">không thể hoàn tác</b>.
                        </p>
                        <div className="flex gap-3">
                            <button 
                                onClick={() => setShowDeleteAllModal(false)} 
                                disabled={isProcessing} 
                                className="flex-1 py-3 bg-gray-100 font-bold rounded-lg text-gray-700 hover:bg-gray-200"
                            >
                                Hủy bỏ
                            </button>
                            <button 
                                onClick={executeDeleteAll} 
                                disabled={isProcessing} 
                                className="flex-1 py-3 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 shadow-lg"
                            >
                                {isProcessing ? "Đang xử lý..." : "Xác nhận XÓA HẾT"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
