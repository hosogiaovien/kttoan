
import React, { useState } from 'react';
import { Quiz, TeacherProfile, ClassRoom } from '../../../types';
import { Plus, Trash2, Calendar, Lock, Unlock, Shuffle, AlertTriangle, Loader2 } from 'lucide-react';
import { deleteDoc, doc, collection, query, where, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../../../firebase';

interface QuizListProps {
  quizzes: Quiz[];
  classes: ClassRoom[];
  profile: TeacherProfile;
  onEdit: (q: Quiz) => void;
  onPreview: (q: Quiz) => void;
  onCreate: () => void;
  onRefresh: () => void;
}

export const QuizList: React.FC<QuizListProps> = ({ quizzes, classes, profile, onEdit, onPreview, onCreate, onRefresh }) => {
    const [quizToDelete, setQuizToDelete] = useState<Quiz | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteStatus, setDeleteStatus] = useState('');

    const executeDelete = async () => {
        if (!quizToDelete) return;
        setIsDeleting(true);
        setDeleteStatus('Đang tìm dữ liệu liên quan...');
        
        try {
            // 1. Tìm tất cả kết quả thi (quiz_results) của đề này
            // Bước này quan trọng để xóa sạch ảnh/nội dung lưu trong lịch sử làm bài
            const resultsRef = collection(db, "quiz_results");
            const q = query(resultsRef, where("quizId", "==", quizToDelete.id));
            const snapshot = await getDocs(q);

            setDeleteStatus(`Đang xóa ${snapshot.size} bài làm và đề thi...`);

            // 2. Thực hiện xóa theo Batch (Gộp nhiều lệnh xóa thành 1 request)
            const batch = writeBatch(db);
            
            // Xóa từng kết quả thi
            snapshot.docs.forEach((doc) => {
                batch.delete(doc.ref);
            });

            // Xóa chính cái đề thi
            const quizRef = doc(db, "quizzes", quizToDelete.id);
            batch.delete(quizRef);

            // 3. Gửi lệnh lên Server
            await batch.commit();

            onRefresh();
            setQuizToDelete(null);
            setDeleteStatus('');
        } catch(e: any) {
            console.error(e);
            alert("Lỗi xóa: " + e.message);
            setDeleteStatus('');
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <div>
            <button onClick={onCreate} className="mb-6 bg-green-600 text-white px-6 py-3 rounded-lg font-bold shadow hover:bg-green-700 flex items-center"><Plus className="w-5 h-5 mr-2"/> Soạn Đề Mới</button>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {quizzes.map(q => (
                    <div key={q.id} className="border p-5 rounded-xl hover:shadow-lg transition bg-white relative group">
                        <div className="flex justify-between items-start mb-2">
                            <h3 className="font-bold text-lg leading-tight group-hover:text-brand-600 transition">{q.title}</h3>
                            <span className="text-[10px] text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full whitespace-nowrap ml-2 flex items-center">
                                <Calendar className="w-3 h-3 mr-1"/>
                                {new Date(q.createdAt).toLocaleDateString('vi-VN')}
                            </span>
                        </div>
                        <div className="text-sm text-gray-500 mb-4 space-y-1">
                            <p>{q.questions.length} câu • {q.timeLimit ? q.timeLimit + ' phút' : 'Không giới hạn'}</p>
                            <div className="flex items-center gap-2">
                                {q.isPublic ? (
                                    q.accessCode ? 
                                    <span className="text-orange-600 font-bold text-xs bg-orange-50 px-2 py-0.5 rounded flex items-center"><Lock className="w-3 h-3 mr-1"/> Mã: {profile.teacherCode}{q.accessCode}</span>
                                    : <span className="text-green-600 font-bold text-xs bg-green-50 px-2 py-0.5 rounded flex items-center"><Unlock className="w-3 h-3 mr-1"/> Mã: {profile.teacherCode}</span>
                                ) : (
                                    <span className="text-gray-400 font-bold text-xs">✗ Khóa (Chỉ Lớp)</span>
                                )}
                                {q.shuffleQuestions && (
                                    <span className="text-purple-600 font-bold text-xs bg-purple-50 px-2 py-0.5 rounded flex items-center"><Shuffle className="w-3 h-3 mr-1"/> Trộn đề</span>
                                )}
                            </div>
                            <p className="text-xs truncate" title={q.assignedClassIds && q.assignedClassIds.length > 0 ? classes.filter(c => q.assignedClassIds?.includes(c.id)).map(c => c.name).join(', ') : 'Chưa giao lớp nào'}>
                                Giao cho: {q.assignedClassIds && q.assignedClassIds.length > 0 ? classes.filter(c => q.assignedClassIds?.includes(c.id)).map(c => c.name).join(', ') : 'Chưa giao lớp nào'}
                            </p>
                        </div>
                        <div className="flex gap-2 pt-3 border-t">
                            <button onClick={(e) => { e.stopPropagation(); onEdit(q); }} className="flex-1 py-2 bg-blue-50 text-blue-700 rounded hover:bg-blue-100 text-sm font-bold">Sửa</button>
                            <button onClick={() => onPreview(q)} className="flex-1 py-2 bg-gray-50 text-gray-700 rounded hover:bg-gray-100 text-sm font-bold">Xem</button>
                            <button onClick={(e) => { e.stopPropagation(); setQuizToDelete(q); }} className="px-3 py-2 bg-red-50 text-red-600 rounded hover:bg-red-100" title="Xóa đề này"><Trash2 className="w-4 h-4"/></button>
                        </div>
                    </div>
                ))}
            </div>

            {quizzes.length === 0 && (
                <div className="text-center py-12 border-2 border-dashed border-gray-200 rounded-xl">
                    <p className="text-gray-400">Chưa có đề thi nào.</p>
                </div>
            )}

            {/* DELETE MODAL */}
            {quizToDelete && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white p-8 rounded-xl max-w-sm w-full text-center shadow-2xl animate-[bounce_0.2s_ease-out]">
                        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4"/>
                        <h3 className="font-bold text-xl mb-2 text-red-600">Xóa vĩnh viễn đề thi?</h3>
                        <p className="text-gray-800 mb-2 font-bold text-lg">{quizToDelete.title}</p>
                        <p className="text-gray-500 text-sm mb-6 bg-red-50 p-3 rounded border border-red-100">
                            Hành động này sẽ xóa đề thi VÀ <b>tất cả bài làm/lịch sử</b> của học sinh liên quan đến đề này. Không thể hoàn tác.
                        </p>
                        
                        {deleteStatus && (
                            <div className="mb-4 text-blue-600 font-bold flex items-center justify-center animate-pulse">
                                <Loader2 className="w-4 h-4 mr-2 animate-spin"/> {deleteStatus}
                            </div>
                        )}

                        <div className="flex gap-3">
                            <button onClick={() => setQuizToDelete(null)} disabled={isDeleting} className="flex-1 py-3 bg-gray-100 font-bold rounded-lg text-gray-700 hover:bg-gray-200">Hủy</button>
                            <button onClick={executeDelete} disabled={isDeleting} className="flex-1 py-3 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 shadow-lg">
                                {isDeleting ? "Đang xử lý..." : "Xác nhận XÓA"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
