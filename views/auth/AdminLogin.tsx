
import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../../firebase'; // Import auth from your firebase config

interface AdminLoginProps {
  onSuccess: () => void;
  onBack: () => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onSuccess, onBack }) => {
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    
    try {
      // 1. Chỉ cho phép đúng 1 email này làm Admin
      const ADMIN_EMAIL = 'hungquoc9@gmail.com';
      if (user.trim().toLowerCase() !== ADMIN_EMAIL) {
          alert("Tài khoản này không có quyền Admin.");
          setIsLoading(false);
          return;
      }

      // 2. Nếu đúng là email admin, mới đăng nhập vào Firebase để check mật khẩu
      await signInWithEmailAndPassword(auth, user, pass);
      
      // Nếu không bị nhảy vào catch (tức là mật khẩu đúng), thì vào bảng điều khiển
      onSuccess();
    } catch (error: any) {
      console.error("Login error:", error);
      alert("LỖI TỪ MÁY CHỦ FIREBASE:\n" + (error.message || error) + "\n\nNếu lỗi 'unauthorized domain', hãy nhớ thêm detoan.vercel.app vào Vùng an toàn của Firebase.\nNếu lỗi 'invalid API key', vui lòng kiểm tra lại 6 dòng Biến Môi Trường (Environment Variables) trong Vercel Setting.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-8 rounded-xl shadow-md border border-gray-100">
      <h2 className="text-2xl font-bold mb-6 text-center text-gray-800">Admin Login</h2>
      <form onSubmit={handleLogin} className="space-y-4">
        <div>
           <label className="block text-sm font-medium text-gray-700 mb-1">Tài khoản</label>
           <input 
            type="text" 
            placeholder="Nhập tài khoản quản trị" 
            className="w-full p-3 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-gray-400 outline-none" 
            value={user} 
            onChange={e => setUser(e.target.value)} 
            autoComplete="off"
          />
        </div>
        
        <div>
           <label className="block text-sm font-medium text-gray-700 mb-1">Mật khẩu</label>
           <div className="relative">
              <input 
                type={showPass ? "text" : "password"} 
                placeholder="Nhập mật khẩu" 
                className="w-full p-3 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-gray-400 outline-none pr-10" 
                value={pass} 
                onChange={e => setPass(e.target.value)} 
                autoComplete="new-password"
              />
              <button 
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-3 top-3 text-gray-400 hover:text-gray-600"
              >
                {showPass ? <EyeOff className="w-5 h-5"/> : <Eye className="w-5 h-5"/>}
              </button>
           </div>
        </div>

        <button type="submit" className="w-full bg-gray-800 text-white p-3 rounded-lg font-bold hover:bg-gray-900 transition shadow-lg">
            Đăng nhập
        </button>
      </form>
      
      <div className="mt-6 text-center border-t pt-4">
          <button onClick={onBack} className="text-sm text-gray-500 hover:text-gray-800 hover:underline">
            ← Quay lại trang chủ
          </button>
      </div>
    </div>
  );
};
