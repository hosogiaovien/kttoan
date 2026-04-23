
import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import { TeacherProfile, Quiz, ClassRoom, QuizResult, StudentAccount } from '../../types';
import { LogOut, Settings, BarChart3, Gamepad2, UserCog, Eye } from 'lucide-react';

// Sub Components
import { QuizList } from './quizzes/QuizList';
import { QuizEditor } from './quizzes/QuizEditor';
import { ClassManager } from './classes/ClassManager';
import { GradeManager } from './grades/GradeManager';
import { GameCenter } from './games/GameCenter';
import { ProfileModal } from './profile/ProfileModal';
import { StudentTakeQuiz } from '../student/StudentTakeQuiz';

interface TeacherDashboardProps {
  profile: TeacherProfile;
  onLogout: () => void;
  onPreviewQuiz: (q: Quiz) => void;
  onProfileUpdate?: (profile: TeacherProfile) => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({ 
  profile, onLogout, onPreviewQuiz, onProfileUpdate 
}) => {
    // --- STATE ---
    const [activeTab, setActiveTab] = useState<'quizzes' | 'classes' | 'grades' | 'games'>('quizzes');
    
    // Data
    const [quizzes, setQuizzes] = useState<Quiz[]>([]);
    const [classes, setClasses] = useState<ClassRoom[]>([]);
    const [studentsForGame, setStudentsForGame] = useState<StudentAccount[]>([]);
    const [gameSelectedClassId, setGameSelectedClassId] = useState('');

    // Editor State
    const [isEditingQuiz, setIsEditingQuiz] = useState(false);
    const [quizToEdit, setQuizToEdit] = useState<Quiz | null>(null);

    // Profile State
    const [showProfileModal, setShowProfileModal] = useState(false);

    // Review Mode
    const [reviewingQuiz, setReviewingQuiz] = useState<Quiz | null>(null);
    const [reviewingResult, setReviewingResult] = useState<QuizResult | null>(null);

    // --- EFFECTS ---
    useEffect(() => {
        if(profile.uid) {
            fetchQuizzes();
            fetchClasses();
        }
    }, [profile.uid]);

    // --- DATA FETCHING ---
    const fetchQuizzes = async () => {
        const q = query(collection(db, "quizzes"), where("teacherId", "==", profile.uid));
        const snap = await getDocs(q);
        const list: Quiz[] = [];
        snap.forEach(d => list.push({ id: d.id, ...(d.data() as any) } as Quiz));
        list.sort((a,b) => b.createdAt - a.createdAt);
        setQuizzes(list);
    };

    const fetchClasses = async () => {
        const q = query(collection(db, "classes"), where("teacherId", "==", profile.uid));
        const snap = await getDocs(q);
        const list: ClassRoom[] = [];
        snap.forEach(d => list.push({ id: d.id, ...(d.data() as any) } as ClassRoom));
        list.sort((a,b) => a.name.localeCompare(b.name));
        setClasses(list);
    };

    const fetchStudentsForGame = async (classId: string) => {
        const q = query(collection(db, "students"), where("classId", "==", classId));
        const snap = await getDocs(q);
        const list: StudentAccount[] = [];
        snap.forEach(d => list.push({ id: d.id, ...d.data() } as StudentAccount));
        setStudentsForGame(list);
    };

    // --- ACTIONS ---
    const handleReview = (r: QuizResult) => {
        const quiz = quizzes.find(q => q.id === r.quizId);
        if(quiz) {
            setReviewingQuiz(quiz);
            setReviewingResult(r);
        } else {
            alert("Đề thi gốc không tìm thấy (có thể đã bị xóa).");
        }
    };

    // --- RENDER REVIEW MODE ---
    if (reviewingQuiz && reviewingResult) {
        return (
            <div className="min-h-screen bg-gray-100 flex flex-col">
                <div className="bg-orange-600 text-white p-3 px-6 text-sm font-bold shadow-md flex justify-between items-center sticky top-0 z-50">
                    <div className="flex items-center gap-2">
                        <Eye className="w-5 h-5"/>
                        <span>GIÁO VIÊN: Đang xem lại bài làm của HS <u>{reviewingResult.studentName}</u></span>
                    </div>
                    <button 
                        onClick={() => { setReviewingResult(null); setReviewingQuiz(null); }} 
                        className="bg-white text-orange-600 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider hover:bg-gray-100 transition shadow"
                    >
                        Đóng (Quay lại)
                    </button>
                </div>
                <div className="flex-1 p-6 md:p-8 overflow-y-auto">
                    <StudentTakeQuiz 
                        quiz={reviewingQuiz}
                        student={null}
                        reviewResult={reviewingResult}
                        onBack={() => { setReviewingResult(null); setReviewingQuiz(null); }}
                    />
                </div>
            </div>
        )
    }

    // --- MAIN RENDER ---
    return (
        <div>
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4">
                <h1 className="text-2xl md:text-3xl font-bold text-gray-800 flex items-center gap-2">
                    <span className="bg-brand-100 text-brand-700 p-2 rounded-lg"><UserCog className="w-8 h-8"/></span>
                    <div className="flex flex-col">
                        <span>GV: {profile.name || profile.email}</span>
                        <span className="text-sm font-normal text-gray-500">{profile.school}</span>
                    </div>
                </h1>
                <div className="flex gap-3">
                    <button onClick={() => setShowProfileModal(true)} className="flex items-center text-gray-700 bg-white border border-gray-300 px-4 py-2 rounded-lg hover:bg-gray-50 transition shadow-sm font-medium">
                        <Settings className="w-5 h-5 mr-2" /> Thông tin
                    </button>
                    <button onClick={onLogout} className="flex items-center text-red-600 bg-red-50 border border-red-100 px-4 py-2 rounded-lg hover:bg-red-100 transition font-bold">
                        <LogOut className="w-5 h-5 mr-2" /> Thoát
                    </button>
                </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-8 min-h-[500px]">
                {/* Tabs */}
                <div className="flex border-b border-gray-200 overflow-x-auto">
                    {['quizzes', 'classes', 'grades', 'games'].map(tab => (
                        <button 
                            key={tab}
                            onClick={() => { setActiveTab(tab as any); setIsEditingQuiz(false); }} 
                            className={`flex-1 p-4 font-medium transition whitespace-nowrap capitalize ${activeTab === tab ? 'bg-brand-50 text-brand-700 border-b-2 border-brand-500' : 'text-gray-500 hover:bg-gray-50'}`}
                        >
                            {tab === 'quizzes' && 'Quản lý Đề Thi'}
                            {tab === 'classes' && 'Quản lý Lớp Học'}
                            {tab === 'grades' && <span className="flex items-center justify-center"><BarChart3 className="w-4 h-4 mr-2"/> Quản lý Điểm</span>}
                            {tab === 'games' && <span className="flex items-center justify-center"><Gamepad2 className="w-4 h-4 mr-2"/> Trò Chơi</span>}
                        </button>
                    ))}
                </div>

                <div className="p-6">
                    {/* --- QUIZZES TAB --- */}
                    {activeTab === 'quizzes' && (
                        isEditingQuiz ? (
                            <QuizEditor 
                                profile={profile}
                                quizToEdit={quizToEdit}
                                classes={classes}
                                onCancel={() => setIsEditingQuiz(false)}
                                onSaveSuccess={() => { setIsEditingQuiz(false); fetchQuizzes(); }}
                            />
                        ) : (
                            <QuizList 
                                quizzes={quizzes}
                                classes={classes}
                                profile={profile}
                                onCreate={() => { setQuizToEdit(null); setIsEditingQuiz(true); }}
                                onEdit={(q) => { setQuizToEdit(q); setIsEditingQuiz(true); }}
                                onPreview={onPreviewQuiz}
                                onRefresh={fetchQuizzes}
                            />
                        )
                    )}

                    {/* --- CLASSES TAB --- */}
                    {activeTab === 'classes' && (
                        <ClassManager 
                            profile={profile}
                            classes={classes}
                            onRefresh={fetchClasses}
                        />
                    )}

                    {/* --- GRADES TAB --- */}
                    {activeTab === 'grades' && (
                        <GradeManager 
                            quizzes={quizzes}
                            classes={classes}
                            onReview={handleReview}
                        />
                    )}

                    {/* --- GAMES TAB --- */}
                    {activeTab === 'games' && (
                        <div className="h-full">
                            <div className="mb-6 flex flex-col md:flex-row items-center gap-4 bg-purple-50 p-4 rounded-xl border border-purple-100">
                                <div className="flex-1 w-full">
                                    <label className="block text-sm font-bold text-purple-800 mb-2">Chọn Lớp để Tổ chức Trò chơi:</label>
                                    <select 
                                        value={gameSelectedClassId} 
                                        onChange={(e) => {
                                            setGameSelectedClassId(e.target.value);
                                            if(e.target.value) fetchStudentsForGame(e.target.value);
                                        }}
                                        className="w-full p-3 border border-purple-200 rounded-lg bg-white text-gray-900 outline-none focus:ring-2 focus:ring-purple-500"
                                    >
                                        <option value="">-- Vui lòng chọn lớp --</option>
                                        {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                </div>
                            </div>
                            {gameSelectedClassId ? (
                                <GameCenter 
                                    students={studentsForGame} 
                                    className={classes.find(c => c.id === gameSelectedClassId)?.name || '...'}
                                />
                            ) : (
                                <div className="flex flex-col items-center justify-center py-20 text-center opacity-60">
                                    <Gamepad2 className="w-24 h-24 text-gray-300 mb-4"/>
                                    <h3 className="text-xl font-bold text-gray-500">Chưa chọn lớp học</h3>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Profile Modal */}
            {showProfileModal && (
                <ProfileModal 
                    profile={profile}
                    onClose={() => setShowProfileModal(false)}
                    onUpdate={(p) => { 
                        if(onProfileUpdate) onProfileUpdate(p);
                        setShowProfileModal(false); 
                    }}
                />
            )}
        </div>
    );
};
