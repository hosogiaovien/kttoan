
import React, { useState } from 'react';
import { updateDoc, doc } from 'firebase/firestore';
import { db } from '../../../firebase';
import { TeacherProfile } from '../../../types';
import { X } from 'lucide-react';

interface ProfileModalProps {
  profile: TeacherProfile;
  onClose: () => void;
  onUpdate: (p: TeacherProfile) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ profile, onClose, onUpdate }) => {
    const [newName, setNewName] = useState(profile.name || '');
    const [newSchool, setNewSchool] = useState(profile.school || '');
    const [newCode, setNewCode] = useState(profile.teacherCode);
    const [changePassVal, setChangePassVal] = useState('');
    const [msg, setMsg] = useState('');

    const saveConfig = async () => {
        try {
            await updateDoc(doc(db, "users", profile.uid), { 
                teacherCode: newCode, 
                school: newSchool, 
                name: newName 
            });
            onUpdate({ ...profile, teacherCode: newCode, school: newSchool, name: newName });
            setMsg('Đã lưu thông tin!');
        } catch (e: any) { alert("Lỗi lưu: " + e.message); }
    };

    const handleChangePassword = async () => {
        if(profile.accountType !== 'simple') return;
        if(!changePassVal || changePassVal.length < 6) return alert("Mật khẩu quá ngắn!");
        try {
            await updateDoc(doc(db, "users", profile.uid), { password: changePassVal });
            setChangePassVal('');
            alert("Đã đổi mật khẩu");
        } catch (e: any) { alert("Lỗi: " + e.message); }
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
            <div className="bg-white rounded-2xl p-8 max-w-lg w-full shadow-2xl">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold text-gray-800">Thông tin cá nhân</h3>
                    <button onClick={onClose}><X/></button>
                </div>
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-bold text-gray-700">Tên hiển thị</label>
                        <input className="w-full p-3 border rounded-lg bg-white text-gray-900" value={newName} onChange={e => setNewName(e.target.value)}/>
                    </div>
                    <div>
                        <label className="block text-sm font-bold text-gray-700">Trường học</label>
                        <input className="w-full p-3 border rounded-lg bg-white text-gray-900" value={newSchool} onChange={e => setNewSchool(e.target.value)}/>
                    </div>
                    <div>
                        <label className="block text-sm font-bold text-gray-700">Mã Giáo Viên</label>
                        <input className="w-full p-3 border rounded-lg bg-white text-gray-900 font-mono" value={newCode} onChange={e => setNewCode(e.target.value)}/>
                    </div>
                    
                    {profile.accountType === 'simple' && (
                        <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200 mt-4">
                            <h4 className="font-bold text-yellow-800 mb-2">Đổi mật khẩu</h4>
                            <div className="flex gap-2">
                                <input type="text" className="flex-1 p-2 border border-yellow-300 rounded bg-white text-gray-900" placeholder="Mật khẩu mới..." value={changePassVal} onChange={e => setChangePassVal(e.target.value)}/>
                                <button onClick={handleChangePassword} className="bg-yellow-600 text-white px-4 rounded font-bold">Lưu</button>
                            </div>
                        </div>
                    )}

                    {msg && <div className="text-green-600 text-sm font-bold text-center">{msg}</div>}
                    <button onClick={saveConfig} className="w-full bg-brand-600 text-white py-3 rounded-xl font-bold mt-4 hover:bg-brand-700">Lưu thay đổi</button>
                </div>
            </div>
        </div>
    );
};
