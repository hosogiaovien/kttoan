
import React, { useState, useEffect } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, query, where, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../../../firebase';
import { TeacherProfile, ClassRoom, StudentAccount } from '../../../types';
import { Plus, Trash2, Edit, Download, Upload, UserPlus, UserX } from 'lucide-react';

interface ClassManagerProps {
  profile: TeacherProfile;
  classes: ClassRoom[];
  onRefresh: () => void;
  // We pass selected class up if needed, but managing internal state is better for this tab view
}

export const ClassManager: React.FC<ClassManagerProps> = ({ profile, classes, onRefresh }) => {
    const [selectedClass, setSelectedClass] = useState<ClassRoom | null>(null);
    const [students, setStudents] = useState<StudentAccount[]>([]);
    
    // Class CRUD
    const [isCreatingClass, setIsCreatingClass] = useState(false);
    const [newClassName, setNewClassName] = useState('');
    const [classToDelete, setClassToDelete] = useState<ClassRoom | null>(null);

    // Student CRUD
    const [isCreatingStudent, setIsCreatingStudent] = useState(false);
    const [isImportingStudents, setIsImportingStudents] = useState(false);
    const [newStudentName, setNewStudentName] = useState('');
    const [newStudentUser, setNewStudentUser] = useState('');
    const [newStudentPass, setNewStudentPass] = useState('');
    const [studentImportText, setStudentImportText] = useState('');
    const [editingStudent, setEditingStudent] = useState<StudentAccount | null>(null);
    const [studentToDelete, setStudentToDelete] = useState<StudentAccount | null>(null);
    const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);

    useEffect(() => {
        if (selectedClass) {
            fetchStudents(selectedClass.id);
        } else {
            setStudents([]);
        }
    }, [selectedClass]);

    const fetchStudents = async (classId: string) => {
        const q = query(collection(db, "students"), where("classId", "==", classId));
        const snap = await getDocs(q);
        const list: StudentAccount[] = [];
        snap.forEach(d => list.push({ id: d.id, ...d.data() } as StudentAccount));
        list.sort((a,b) => (a.order || 999) - (b.order || 999));
        setStudents(list);
    };

    const createClass = async () => {
        if (!newClassName.trim()) return;
        try {
            await addDoc(collection(db, "classes"), {
                teacherId: profile.uid,
                name: newClassName.trim(),
                createdAt: Date.now()
            });
            setNewClassName('');
            setIsCreatingClass(false);
            onRefresh();
        } catch (e: any) { alert(e.message) }
    };

    const executeDeleteClass = async () => {
        if (!classToDelete) return;
        setIsProcessing(true);
        try {
            const batch = writeBatch(db);
            const qS = query(collection(db, "students"), where("classId", "==", classToDelete.id));
            const snapS = await getDocs(qS);
            snapS.forEach(d => batch.delete(d.ref));
            batch.delete(doc(db, "classes", classToDelete.id));
            await batch.commit();
            
            if(selectedClass?.id === classToDelete.id) {
                setSelectedClass(null);
                setStudents([]);
            }
            onRefresh();
            setClassToDelete(null);
        } catch (e: any) { alert("Lỗi xóa lớp: " + e.message); } 
        finally { setIsProcessing(false); }
    };

    const handleManualAddStudent = async () => {
        if(!selectedClass) return;
        if(!newStudentName || !newStudentUser || !newStudentPass) return alert("Nhập đủ thông tin");
        setIsProcessing(true);
        try {
             const prefix = `${profile.teacherCode}${selectedClass.name.replace(/\s+/g, '')}`;
             const finalUser = `${prefix}${newStudentUser}`;
             const qCheck = query(collection(db, "students"), where("username", "==", finalUser));
             const snap = await getDocs(qCheck);
             if(!snap.empty) { setIsProcessing(false); return alert("Username đã tồn tại!"); }

             await addDoc(collection(db, "students"), {
                 teacherId: profile.uid, classId: selectedClass.id, username: finalUser, password: newStudentPass, fullName: newStudentName, order: students.length + 1
             });
             setNewStudentName(''); setNewStudentUser(''); setNewStudentPass('');
             fetchStudents(selectedClass.id);
        } catch(e: any) { alert(e.message) }
        finally { setIsProcessing(false) }
    };

    const handleImportStudents = async () => {
        if(!selectedClass || !studentImportText.trim()) return;
        setIsProcessing(true);
        const lines = studentImportText.split(/\r?\n/);
        const batch = writeBatch(db);
        const prefix = `${profile.teacherCode}${selectedClass.name.replace(/\s+/g, '')}`;
        let added = 0;
        let currentOrder = students.length > 0 ? Math.max(...students.map(s => s.order || 0)) : 0;

        for(const line of lines) {
            if(!line.trim()) continue;
            let parts = line.split('\t');
            if (parts.length < 2) { const alt = line.split(/[\t|;]|\s{2,}/); if (alt.length > 1) parts = alt; }
            parts = parts.map(s => s.trim()).filter(Boolean);
            
            if(parts.length >= 1 && parts[0]) {
                const name = parts[0];
                let userSuffix = parts.length >= 2 ? parts[1] : `hs${Math.floor(Math.random()*10000)}`;
                let pass = parts.length >= 3 ? parts[2] : '123456';
                const finalUser = `${prefix}${userSuffix}`;
                currentOrder++;
                const ref = doc(collection(db, "students"));
                batch.set(ref, { teacherId: profile.uid, classId: selectedClass.id, username: finalUser, password: pass, fullName: name, order: currentOrder });
                added++;
            }
        }
        try {
            await batch.commit();
            alert(`Đã thêm ${added} học sinh.`);
            setStudentImportText('');
            setIsImportingStudents(false);
            fetchStudents(selectedClass.id);
        } catch (e: any) { alert("Lỗi import: " + e.message) }
        finally { setIsProcessing(false) }
    };

    const handleUpdateStudent = async () => {
        if (!editingStudent) return;
        setIsProcessing(true);
        try {
            const updateData: any = { fullName: editingStudent.fullName };
            if (editingStudent.password && editingStudent.password.trim() !== '') {
                updateData.password = editingStudent.password;
            }
            await updateDoc(doc(db, "students", editingStudent.id), updateData);
            alert("Cập nhật thành công!");
            setEditingStudent(null);
            if(selectedClass) fetchStudents(selectedClass.id);
        } catch(e: any) { alert("Lỗi: " + e.message); }
        finally { setIsProcessing(false); }
    };

    const executeDeleteStudent = async () => {
        if (!studentToDelete) return;
        setIsProcessing(true);
        try {
            await deleteDoc(doc(db, "students", studentToDelete.id));
            if(selectedClass) fetchStudents(selectedClass.id);
            setStudentToDelete(null);
        } catch(e: any) { alert("Lỗi: " + e.message); }
        finally { setIsProcessing(false); }
    };

    const executeDeleteAllStudents = async () => {
        if(!selectedClass) return;
        setIsProcessing(true);
        try {
            const batch = writeBatch(db);
            students.forEach(s => batch.delete(doc(db, "students", s.id)));
            await batch.commit();
            fetchStudents(selectedClass.id);
            setShowDeleteAllModal(false);
        } catch(e: any) { alert("Lỗi: " + e.message); }
        finally { setIsProcessing(false); }
    };

    const exportClassToCSV = () => {
        if(!selectedClass || students.length === 0) return;
        let csv = "STT,Ho Ten,Tai Khoan,Mat Khau\n";
        students.forEach(s => { csv += `${s.order || ''},"${s.fullName}",${s.username},${s.password}\n`; });
        const blob = new Blob(["\uFEFF"+csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", `DanhSach_${selectedClass.name}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="flex flex-col md:flex-row gap-6 h-full">
            <div className="w-full md:w-1/3 border-r border-gray-100 pr-4">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-gray-700">Danh sách Lớp</h3>
                    <button onClick={() => setIsCreatingClass(true)} className="p-2 bg-green-100 text-green-700 rounded hover:bg-green-200"><Plus className="w-4 h-4"/></button>
                </div>
                
                {isCreatingClass && (
                    <div className="mb-4 p-3 bg-gray-50 rounded border border-gray-200">
                        <input className="w-full mb-2 p-2 border border-gray-300 rounded bg-white text-gray-900" placeholder="Tên lớp (VD: 12A1)" value={newClassName} onChange={e => setNewClassName(e.target.value)} />
                        <div className="flex justify-end gap-2">
                            <button onClick={() => setIsCreatingClass(false)} className="text-sm text-gray-500">Hủy</button>
                            <button onClick={createClass} className="text-sm bg-brand-600 text-white px-3 py-1 rounded">Lưu</button>
                        </div>
                    </div>
                )}
                <div className="space-y-2">
                    {classes.map(c => (
                        <div key={c.id} className={`flex items-center justify-between p-1 rounded-lg border transition-all ${selectedClass?.id === c.id ? 'bg-brand-50 border-brand-200 shadow-sm' : 'border-transparent hover:bg-gray-50 hover:border-gray-200'}`}>
                            <div onClick={() => setSelectedClass(c)} className="flex-1 p-3 cursor-pointer font-bold text-gray-700">{c.name}</div>
                            <button type="button" onClick={(e) => {e.stopPropagation(); setClassToDelete(c)}} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded"><Trash2 className="w-4 h-4"/></button>
                        </div>
                    ))}
                </div>
            </div>
            <div className="flex-1 pl-2">
                {selectedClass ? (
                    <>
                        <div className="flex justify-between items-center mb-6 border-b pb-4">
                            <div>
                                <h2 className="text-2xl font-bold text-brand-700">Lớp {selectedClass.name}</h2>
                                <p className="text-xs text-gray-400 mt-1">Mã User: <span className="font-mono bg-gray-100 px-1">{profile.teacherCode}{selectedClass.name.replace(/\s+/g, '')}[User]</span></p>
                            </div>
                            <div className="flex gap-2">
                                <button onClick={exportClassToCSV} className="flex items-center px-3 py-2 bg-teal-100 text-teal-700 rounded hover:bg-teal-200"><Download className="w-4 h-4 mr-2"/> Xuất Excel</button>
                                <button onClick={() => {setIsCreatingStudent(true); setIsImportingStudents(false);}} className="flex items-center px-3 py-2 bg-green-100 text-green-700 rounded hover:bg-green-200"><UserPlus className="w-4 h-4 mr-2"/> Thêm</button>
                                <button onClick={() => {setIsImportingStudents(true); setIsCreatingStudent(false);}} className="flex items-center px-3 py-2 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"><Upload className="w-4 h-4 mr-2"/> Import</button>
                                <button onClick={() => setShowDeleteAllModal(true)} className="flex items-center px-3 py-2 bg-red-100 text-red-700 rounded hover:bg-red-200 border border-red-200 shadow-sm"><UserX className="w-4 h-4 mr-2"/> Xóa Hết</button>
                            </div>
                        </div>
                        
                        <div>
                            {isCreatingStudent && (
                                <div className="bg-green-50 p-4 rounded-lg mb-4 border border-green-200">
                                    <div className="grid grid-cols-3 gap-3 mb-3">
                                        <input className="p-2 border border-gray-300 rounded text-sm bg-white text-gray-900" placeholder="Họ và Tên" value={newStudentName} onChange={e => setNewStudentName(e.target.value)} />
                                        <input className="p-2 border border-gray-300 rounded text-sm bg-white text-gray-900" placeholder="username suffix" value={newStudentUser} onChange={e => setNewStudentUser(e.target.value)} />
                                        <input className="p-2 border border-gray-300 rounded text-sm bg-white text-gray-900" placeholder="Mật khẩu" value={newStudentPass} onChange={e => setNewStudentPass(e.target.value)} />
                                    </div>
                                    <button onClick={handleManualAddStudent} className="bg-green-600 text-white px-4 py-2 rounded text-sm font-bold">Lưu HS</button>
                                </div>
                            )}
                            {isImportingStudents && (
                                <div className="bg-blue-50 p-4 rounded-lg mb-4 border border-blue-200">
                                    <h4 className="font-bold mb-2 text-blue-800">Nhập nhanh danh sách (Copy từ Excel)</h4>
                                    <p className="text-xs text-gray-600 mb-2">Định dạng 3 cột: <b>Họ và Tên | Username | Password</b></p>
                                    <p className="text-xs text-blue-600 mb-2 italic">Hệ thống sẽ tự động thêm tiền tố <b>{profile.teacherCode}{selectedClass.name.replace(/\s+/g, '')}</b> vào Username.</p>
                                    <textarea className="w-full h-40 p-2 border rounded mb-2 text-sm font-mono bg-white text-gray-900 border-gray-300 outline-none focus:ring-2 focus:ring-blue-500" placeholder={`Nguyen Van A\taa\t123\nTran Thi B\tbb\t456`} value={studentImportText} onChange={e => setStudentImportText(e.target.value)} />
                                    <div className="flex gap-2">
                                        <button onClick={handleImportStudents} className="bg-blue-600 text-white px-4 py-2 rounded font-bold text-sm hover:bg-blue-700 shadow">Thêm danh sách</button>
                                        <button onClick={() => setIsImportingStudents(false)} className="text-gray-600 bg-white border border-gray-300 px-4 py-2 text-sm rounded hover:bg-gray-100">Hủy</button>
                                    </div>
                                </div>
                            )}
                            <div className="max-h-[500px] overflow-y-auto">
                                <table className="w-full text-left">
                                    <thead className="bg-gray-100 text-gray-500 text-xs uppercase sticky top-0">
                                        <tr>
                                            <th className="p-3">STT</th>
                                            <th className="p-3">Họ và tên</th>
                                            <th className="p-3">Tài khoản</th>
                                            <th className="p-3">Mật khẩu</th>
                                            <th className="p-3 text-right">Thao tác</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {students.map((s, idx) => (
                                            <tr key={s.id} className="hover:bg-gray-50 group">
                                                <td className="p-3">{s.order || idx + 1}</td>
                                                <td className="p-3 font-medium">{s.fullName}</td>
                                                <td className="p-3 text-blue-600">{s.username}</td>
                                                <td className="p-3 text-gray-500">******</td>
                                                <td className="p-3 text-right flex justify-end gap-2">
                                                    <button type="button" onClick={(e) => { e.stopPropagation(); setEditingStudent({...s, password: ''}); }} className="p-2 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded transition cursor-pointer" title="Sửa thông tin"><Edit className="w-4 h-4"/></button>
                                                    <button type="button" onClick={(e) => { e.stopPropagation(); setStudentToDelete(s); }} className="text-red-500 hover:text-red-700 hover:bg-red-50 p-2 rounded transition" title="Xóa HS"><Trash2 className="w-4 h-4"/></button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </>
                ) : <div className="h-full flex items-center justify-center text-gray-400">Chọn một lớp để xem chi tiết</div>}
            </div>

            {/* Modals for Delete & Edit are simplified here for brevity but logic is handled by state */}
            {classToDelete && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white p-8 rounded-xl max-w-sm w-full text-center shadow-2xl">
                        <h3 className="font-bold text-xl mb-2 text-red-600">Xóa lớp {classToDelete.name}?</h3>
                        <p className="text-gray-600 mb-6 text-sm">Học sinh trong lớp cũng sẽ bị xóa.</p>
                        <div className="flex gap-3">
                            <button onClick={() => setClassToDelete(null)} disabled={isProcessing} className="flex-1 py-3 bg-gray-100 rounded-lg">Hủy</button>
                            <button onClick={executeDeleteClass} disabled={isProcessing} className="flex-1 py-3 bg-red-600 text-white rounded-lg">Xóa</button>
                        </div>
                    </div>
                </div>
            )}
            
            {studentToDelete && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white p-8 rounded-xl max-w-sm w-full text-center shadow-2xl">
                        <h3 className="font-bold text-xl mb-2 text-red-600">Xóa HS {studentToDelete.fullName}?</h3>
                        <div className="flex gap-3">
                            <button onClick={() => setStudentToDelete(null)} disabled={isProcessing} className="flex-1 py-3 bg-gray-100 rounded-lg">Hủy</button>
                            <button onClick={executeDeleteStudent} disabled={isProcessing} className="flex-1 py-3 bg-red-600 text-white rounded-lg">Xóa</button>
                        </div>
                    </div>
                </div>
            )}

            {showDeleteAllModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white p-8 rounded-xl max-w-sm w-full text-center shadow-2xl border-2 border-red-100">
                        <h3 className="font-bold text-xl mb-2 text-red-700">XÓA TẤT CẢ?</h3>
                        <p className="mb-4">Hành động này không thể hoàn tác.</p>
                        <div className="flex gap-3">
                            <button onClick={() => setShowDeleteAllModal(false)} disabled={isProcessing} className="flex-1 py-3 bg-gray-100 rounded-lg">Hủy</button>
                            <button onClick={executeDeleteAllStudents} disabled={isProcessing} className="flex-1 py-3 bg-red-600 text-white rounded-lg">Xóa Sạch</button>
                        </div>
                    </div>
                </div>
            )}

            {editingStudent && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <div className="bg-white p-6 rounded-2xl shadow-xl w-full max-w-sm">
                        <h3 className="text-xl font-bold mb-4">Sửa HS: {editingStudent.username}</h3>
                        <input className="w-full mb-2 p-2 border rounded text-gray-900 bg-white" value={editingStudent.fullName} onChange={e => setEditingStudent({...editingStudent, fullName: e.target.value})} placeholder="Tên" />
                        <input className="w-full mb-4 p-2 border rounded text-gray-900 bg-white" value={editingStudent.password} onChange={e => setEditingStudent({...editingStudent, password: e.target.value})} placeholder="Mật khẩu mới" />
                        <div className="flex gap-3 justify-end">
                            <button onClick={() => setEditingStudent(null)} className="px-4 py-2 bg-gray-100 rounded">Hủy</button>
                            <button onClick={handleUpdateStudent} className="px-4 py-2 bg-brand-600 text-white rounded">Lưu</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
