import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

window.onerror = function(msg, url, lineNo, columnNo, error) {
  const errorMsg = 'Error: ' + msg + '\nLocation: ' + url + '\nLine: ' + lineNo + ':' + columnNo;
  console.error(errorMsg);
  // UNCONDITIONAL BODY OVERWRITE
  document.body.innerHTML = `
    <div style="background:linear-gradient(to bottom, #721c24, #1a0000); color:#f8d7da; padding:40px; font-family:monospace; height:100vh; overflow:auto;">
      <h1 style="color:#fff; border-bottom:2px solid #f5c6cb; padding-bottom:10px;">🚨 SYSTEM CRASH DETECTED</h1>
      <p style="font-size:18px; font-weight:bold;">${msg}</p>
      <hr style="border:1px solid rgba(255,255,255,0.1); margin:20px 0;"/>
      <pre style="background:rgba(0,0,0,0.3); padding:20px; border-radius:10px; border:1px solid rgba(255,255,255,0.05);">${error?.stack || 'No stack trace available'}</pre>
    </div>
  `;
  return false;
};

const rootElement = document.getElementById('root');
if (rootElement) {
  console.log("🚀 Mounting React App...");
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} else {
  console.error("❌ Root element not found!");
  document.body.innerHTML = '<h1 style="color:red;padding:20px;font-family:sans-serif;">CRITICAL: #root element missing! Check index.html</h1>';
}
