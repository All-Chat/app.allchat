/* eslint-disable @typescript-eslint/prefer-as-const */
/* eslint-disable @next/next/no-img-element */
/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { BotMessageSquare, X } from 'lucide-react';
import type { KeywordIndex } from './chatbot/search';
import { useBrand } from './BrandProvider';
import { rebrand } from '@/lib/brand';

// The assistant is built to cost the page nothing on load:
// - The docs and search code (./chatbot/*) are loaded on demand, not in the page bundle.
// - Keyword search answers instantly, so the chat works as soon as it opens.
// - The AI embedding model loads in a Web Worker, only once the page is idle,
//   and improves answers when it is ready. It never blocks the main thread.

const DEFAULT_SUPPORT_EMAIL = "hello@allchat.in";

type Knowledge = { chunks: string[]; index: KeywordIndex; version: string; keywordScores: (i: KeywordIndex, q: string) => number[] };

let knowledgePromise: Promise<Knowledge> | null = null;
function loadKnowledge(): Promise<Knowledge> {
  if (!knowledgePromise) {
    knowledgePromise = Promise.all([import('./chatbot/knowledge'), import('./chatbot/search')]).then(([kb, search]) => {
      const chunks = search.chunkDocumentation(kb.rawDocumentation);
      return {
        chunks,
        index: search.buildKeywordIndex(chunks),
        version: search.hashText(kb.rawDocumentation),
        keywordScores: search.keywordScores,
      };
    });
  }
  return knowledgePromise;
}

/** Run fn once the page has finished loading and the browser is idle. */
function whenPageIdle(fn: () => void, delayMs: number): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idleId: number | undefined;
  const w = window as any;
  const schedule = () => {
    timer = setTimeout(() => {
      if (cancelled) return;
      if (w.requestIdleCallback) idleId = w.requestIdleCallback(() => !cancelled && fn(), { timeout: 10000 });
      else fn();
    }, delayMs);
  };
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener('load', schedule);
    if (timer) clearTimeout(timer);
    if (idleId !== undefined && w.cancelIdleCallback) w.cancelIdleCallback(idleId);
  };
}

/** Skip the model download for users on data saver or very slow connections; keyword search still works. */
function canUseSmartSearch(): boolean {
  if (typeof Worker === 'undefined') return false;
  const c = (navigator as any).connection;
  if (c?.saveData) return false;
  if (c?.effectiveType && /(^|-)2g$/.test(c.effectiveType)) return false;
  return true;
}

const formatTime = () => {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const formatBeautifully = (text: string) => {
  return text.replace(/->/g, ' ➜ ');
};

export default function Chatbot() {
  const brand = useBrand();
  // Live Chat has its Send button in the bottom-right corner: sit above it there.
  const lift = usePathname() === '/chat' ? 100 : 0;
  const BRAND = brand.name;
  const SUPPORT_EMAIL = brand.supportEmail || DEFAULT_SUPPORT_EMAIL;
  const [isOpen, setIsOpen] = useState(false);
  // Kept only in memory, so a refresh brings the icon back
  const [hidden, setHidden] = useState<false | 'leaving' | true>(false);
  const [messages, setMessages] = useState([
    { text: `Hey there! 👋 I'm Alex, your ${BRAND} assistant. I'm here to help you navigate everything. What's on your mind today?`, sender: 'bot', time: formatTime() }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState('Ready to chat');

  // Drag & Resize State. buttonPos stays null (CSS bottom-right corner) until the user drags it.
  const [isMobile, setIsMobile] = useState(false);
  const [buttonPos, setButtonPos] = useState<{ x: number; y: number } | null>(null);
  const [windowPos, setWindowPos] = useState({ x: 0, y: 0 });
  const [windowSize, setWindowSize] = useState({ width: 380, height: 560 });
  const [dragging, setDragging] = useState<any>(null);
  const [resizing, setResizing] = useState<any>(null);
  const [dragMoved, setDragMoved] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const smartReadyRef = useRef(false);
  const pendingQueriesRef = useRef(new Map<number, (scores: number[] | null) => void>());
  const queryIdRef = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Start the background AI. Safe to call many times.
  const startSmartSearch = useCallback(async () => {
    if (workerRef.current || !canUseSmartSearch()) return;
    try {
      const worker = new Worker(new URL('./chatbot/embed.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      worker.onmessage = (e: MessageEvent) => {
        const msg = e.data;
        if (msg.type === 'ready') {
          smartReadyRef.current = true;
        } else if (msg.type === 'result' || msg.type === 'error') {
          if (msg.type === 'error') console.warn('Assistant AI:', msg.message);
          const resolve = pendingQueriesRef.current.get(msg.id);
          pendingQueriesRef.current.delete(msg.id);
          resolve?.(msg.type === 'result' ? msg.scores : null);
        }
      };
      worker.onerror = (err) => {
        console.warn('Assistant AI unavailable, using keyword search.', err);
        smartReadyRef.current = false;
      };
      const kb = await loadKnowledge();
      worker.postMessage({ type: 'init', chunks: kb.chunks, version: kb.version });
    } catch (err) {
      console.warn('Assistant AI unavailable, using keyword search.', err);
    }
  }, []);

  // Nothing heavy on page load: warm up in the background once the page is idle.
  useEffect(() => {
    const cancel = whenPageIdle(() => {
      loadKnowledge();
      startSmartSearch();
    }, 4000);
    const pending = pendingQueriesRef.current;
    return () => {
      cancel();
      workerRef.current?.terminate();
      workerRef.current = null;
      smartReadyRef.current = false;
      pending.forEach((resolve) => resolve(null));
      pending.clear();
    };
  }, [startSmartSearch]);

  // When the chat is opened, make sure the docs are loaded (tiny, near-instant).
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    loadKnowledge().catch(() => alive && setAiStatus('Error loading help docs'));
    startSmartSearch();
    return () => { alive = false; };
  }, [isOpen, startSmartSearch]);

  const semanticScores = (text: string): Promise<number[] | null> => {
    const worker = workerRef.current;
    if (!worker || !smartReadyRef.current) return Promise.resolve(null);
    const id = ++queryIdRef.current;
    return new Promise((resolve) => {
      pendingQueriesRef.current.set(id, resolve);
      worker.postMessage({ type: 'query', id, text });
      // Never keep the user waiting on the model.
      setTimeout(() => {
        if (pendingQueriesRef.current.delete(id)) resolve(null);
      }, 3000);
    });
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Handle Initial Window Load & Mobile Resize
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      setButtonPos(null); // back to the corner
      if (!mobile) {
        setWindowPos({ x: window.innerWidth - 410, y: window.innerHeight - 610 });
        setWindowSize({ width: 380, height: 560 });
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Global Mouse/Touch Move Listener for Dragging
  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: any) => {
      const touch = e.touches ? e.touches[0] : e;
      const newX = touch.clientX - dragging.offsetX;
      const newY = touch.clientY - dragging.offsetY;

      if (Math.abs(newX - dragging.startX) > 5 || Math.abs(newY - dragging.startY) > 5) {
        setDragMoved(true);
      }

      const maxX = window.innerWidth - (dragging.type === 'button' ? 68 : 200);
      const maxY = window.innerHeight - (dragging.type === 'button' ? 68 : 100);

      if (dragging.type === 'button') {
        setButtonPos({ x: Math.max(0, Math.min(newX, maxX)), y: Math.max(0, Math.min(newY, maxY)) });
      } else {
        setWindowPos({ x: Math.max(0, Math.min(newX, maxX)), y: Math.max(0, Math.min(newY, maxY)) });
      }
    };

    const handleEnd = () => setDragging(null);

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleEnd);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, [dragging]);

  // Global Mouse/Touch Move Listener for Resizing
  useEffect(() => {
    if (!resizing) return;
    const handleMove = (e: any) => {
      const touch = e.touches ? e.touches[0] : e;
      const newW = Math.max(300, resizing.startW + (touch.clientX - resizing.startX));
      const newH = Math.max(400, resizing.startH + (touch.clientY - resizing.startY));
      setWindowSize({
        width: Math.min(newW, window.innerWidth - windowPos.x - 10),
        height: Math.min(newH, window.innerHeight - windowPos.y - 10)
      });
    };
    const handleEnd = () => setResizing(null);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleEnd);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, [resizing, windowPos]);

  const handleStartDrag = (e: any, type: 'button' | 'window') => {
    if (isMobile && type === 'window') return; // Disable window drag on mobile (fullscreen)
    const touch = e.touches ? e.touches[0] : e;
    let target = type === 'button' ? buttonPos : windowPos;
    if (!target) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      target = { x: rect.left, y: rect.top };
    }
    setDragMoved(false);
    setDragging({
      type,
      offsetX: touch.clientX - target.x,
      offsetY: touch.clientY - target.y,
      startX: target.x,
      startY: target.y
    });
  };

  const handleStartResize = (e: any) => {
    e.stopPropagation();
    const touch = e.touches ? e.touches[0] : e;
    setResizing({
      startX: touch.clientX,
      startY: touch.clientY,
      startW: windowSize.width,
      startH: windowSize.height
    });
  };

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return;
    const userMessage = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { text: userMessage, sender: 'user', time: formatTime() }]);
    setIsLoading(true);

    try {
      let botResponse = '';
      const lowerCaseMsg = userMessage.toLowerCase();
      const greetings = ["hi", "hello", "hey", "good morning", "good afternoon", "good evening", "yo", "sup"];
      const isGreeting = greetings.some(g => lowerCaseMsg === g || lowerCaseMsg.startsWith(g + " ") || lowerCaseMsg.startsWith(g + "!"));
      const isHowAreYou = lowerCaseMsg.includes("how are you") || lowerCaseMsg.includes("how you doing");

      if (isGreeting || isHowAreYou) {
        const greetingsResponses = [
          `Hello! 😊 I'm doing great, thanks for asking! How can I help you with ${BRAND} today?`,
          `Hey there! 👋 Welcome to ${BRAND}. What can I do for you?`,
          "Hi! 🌟 I'm ready to assist. Do you have any questions about our platform?"
        ];
        botResponse = greetingsResponses[Math.floor(Math.random() * greetingsResponses.length)];
      } else {
        const kb = await loadKnowledge();
        const keyword = kb.keywordScores(kb.index, userMessage);
        const semantic = await semanticScores(userMessage);

        // Blend AI similarity with keyword matches when the AI is ready; keyword-only until then.
        let best = -1, bestScore = 0;
        for (let i = 0; i < kb.chunks.length; i++) {
          const score = semantic ? 0.7 * semantic[i] + 0.3 * keyword[i] : keyword[i];
          if (score > bestScore) { bestScore = score; best = i; }
        }
        const confident = best >= 0 && (semantic ? semantic[best] > 0.30 || keyword[best] > 0.25 : keyword[best] > 0.2);

        if (confident) {
          const intros = ["Oh, I can definitely help with that! 😊 Here's what I found:", "Great question! Based on the documentation:", "Got it! Here's the scoop on that:"];
          const outro = "Let me know if you need me to explain any part of that! 🤓";
          const randomIntro = intros[Math.floor(Math.random() * intros.length)];
          const formattedDoc = formatBeautifully(kb.chunks[best]);
          botResponse = `${randomIntro}\n\n${formattedDoc}\n\n${outro}`;
        } else {
          botResponse = `Hmm, I'm not entirely sure I caught that. 🤔 I couldn't find anything about that in my documentation. I really want to make sure you get the right help, so could you drop an email to ${SUPPORT_EMAIL}? Our team will take great care of you! 💌`;
        }
      }
      const typingDelay = Math.min(1200, Math.max(400, botResponse.length * 10));
      setTimeout(() => {
        // Help articles say "AllChat"; show the white label name and support email instead
        let shown = rebrand(botResponse, brand);
        if (brand.isWhiteLabel) shown = shown.replace(/hello@allchat\.in/g, SUPPORT_EMAIL);
        setMessages((prev) => [...prev, { text: shown, sender: 'bot', time: formatTime() }]);
        setIsLoading(false);
      }, typingDelay);
    } catch (error: any) {
      setMessages((prev) => [...prev, { text: `Oops! Something went wrong on my end. 🤖 ${error.message}`, sender: 'bot', time: formatTime() }]);
      setIsLoading(false);
    }
  };

  // ✅ NEW: Conditional styles for Mobile vs Desktop
  const winStyle = isMobile ? {
    position: 'fixed' as 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    width: '100%', height: '100dvh',
    borderRadius: 0, border: 'none'
  } : {
    position: 'fixed' as 'fixed',
    left: windowPos.x, top: windowPos.y,
    width: windowSize.width, height: windowSize.height
  };

  const btnSize = isMobile ? 56 : 68;
  const btnStyle = {
    position: 'fixed' as 'fixed',
    ...(buttonPos
      ? { left: buttonPos.x, top: buttonPos.y }
      : { right: isMobile ? 20 : 24, bottom: (isMobile ? 20 : 24) + lift }),
    width: btnSize, height: btnSize
  };

  return (
    <>
      {isOpen && (
        <div 
          className="chatbot-window"
          style={{
            ...winStyle,
            backgroundColor: '#ffffff',
            borderRadius: '20px',
            boxShadow: '0 15px 40px rgba(0,0,0,0.15)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            border: '1px solid #e5e7eb',
            zIndex: 9999,
            animation: 'fadeInUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards'
          }}>
          {/* Header */}
          <div 
            onMouseDown={(e) => handleStartDrag(e, 'window')}
            onTouchStart={(e) => handleStartDrag(e, 'window')}
            style={{
              background: 'linear-gradient(135deg, var(--color-emerald-500, #10b981) 0%, var(--color-teal-600, #0d9488) 100%)',
              padding: '18px 22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              color: 'white',
              flexShrink: 0,
              cursor: isMobile ? 'default' : 'move',
              userSelect: 'none'
            }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ 
                width: '42px', height: '42px', 
                backgroundColor: 'rgba(255,255,255,0.2)', 
                borderRadius: '50%', display: 'flex', 
                alignItems: 'center', justifyContent: 'center', 
                                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
              }}><BotMessageSquare size={24} aria-hidden /></div>
              <div>
                <div style={{ fontWeight: '600', fontSize: '16px', letterSpacing: '0.2px' }}>Alex from {BRAND}</div>
                <div style={{ fontSize: '12px', opacity: '0.9', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                   <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: aiStatus === 'Ready to chat' ? 'var(--color-emerald-400, #34d399)' : '#fbbf24', display: 'inline-block', boxShadow: '0 0 8px currentColor' }}></span>
                   {aiStatus}
                </div>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: 'white', fontSize: '16px', cursor: 'pointer', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              ✕
            </button>
          </div>

          {/* Messages Area */}
          <div style={{ flex: 1, padding: '20px', overflowY: 'auto', backgroundColor: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {messages.map((msg, index) => (
              <div key={index} style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                gap: '4px'
              }}>
                <div style={{
                  backgroundColor: msg.sender === 'user' ? 'var(--color-emerald-500, #10b981)' : '#ffffff',
                  color: msg.sender === 'user' ? 'white' : '#1f2937',
                  padding: '12px 16px',
                  borderRadius: msg.sender === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  fontSize: '14px',
                  lineHeight: '1.5',
                  maxWidth: '85%',
                  boxShadow: '0 2px 5px rgba(0,0,0,0.04)',
                  whiteSpace: 'pre-wrap'
                }}>
                  {msg.text}
                </div>
                <span style={{ fontSize: '10px', color: '#9ca3af', margin: '0 6px' }}>{msg.time}</span>
              </div>
            ))}
            
            {isLoading && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
                <div style={{ backgroundColor: '#ffffff', padding: '14px 18px', borderRadius: '18px 18px 18px 4px', display: 'flex', gap: '6px', boxShadow: '0 2px 5px rgba(0,0,0,0.04)' }}>
                  <span style={{ width: '8px', height: '8px', backgroundColor: '#cbd5e1', borderRadius: '50%', animation: 'bounce 1.4s infinite' }}></span>
                  <span style={{ width: '8px', height: '8px', backgroundColor: '#cbd5e1', borderRadius: '50%', animation: 'bounce 1.4s infinite 0.2s' }}></span>
                  <span style={{ width: '8px', height: '8px', backgroundColor: '#cbd5e1', borderRadius: '50%', animation: 'bounce 1.4s infinite 0.4s' }}></span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div style={{ padding: '14px', backgroundColor: '#ffffff', borderTop: '1px solid #e5e7eb', flexShrink: 0, position: 'relative' }}>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', backgroundColor: '#f1f5f9', padding: '6px 6px 6px 16px', borderRadius: '30px', border: '1px solid #e2e8f0' }}>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                placeholder={aiStatus === 'Ready to chat' ? "Type your message..." : "Hold on, getting ready..."}
                disabled={aiStatus !== 'Ready to chat'}
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  fontSize: '16px',
                  backgroundColor: 'transparent',
                  color: '#0f172a'
                }}
              />
              <button
                onClick={handleSendMessage}
                disabled={isLoading || aiStatus !== 'Ready to chat'}
                style={{
                  backgroundColor: 'var(--color-emerald-500, #10b981)',
                  color: 'white',
                  border: 'none',
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '16px',
                  transition: 'all 0.2s',
                  opacity: (isLoading || aiStatus !== 'Ready to chat') ? 0.4 : 1,
                  flexShrink: 0
                }}
              >
                ➤
              </button>
            </div>
          </div>

          {/* ✅ NEW: Resize Handle (Hidden on Mobile) */}
          {!isMobile && (
            <div 
              onMouseDown={handleStartResize}
              onTouchStart={handleStartResize}
              style={{
                position: 'absolute',
                bottom: 0, right: 0,
                width: '24px', height: '24px',
                cursor: 'nwse-resize',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                opacity: 0.5
              }}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M11 1L1 11M11 5L5 11M11 9L9 11" stroke="#0f172a" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </div>
          )}
        </div>
      )}

      {/* Floating Chat Icon Button */}
      {!isOpen && hidden !== true && (
        <div className="chatbot-fab" style={{ ...btnStyle, zIndex: 9999, animation: hidden ? 'popOut 0.25s ease-in forwards' : 'popIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}>
          <button
            type="button"
            aria-label="Open the assistant"
            onMouseDown={(e) => handleStartDrag(e, 'button')}
            onTouchStart={(e) => handleStartDrag(e, 'button')}
            onClick={() => {
              if (!dragMoved) setIsOpen(true); // Only open if it wasn't a drag
            }}
            style={{
              width: '100%', height: '100%',
              background: 'linear-gradient(135deg, var(--color-emerald-500, #10b981) 0%, var(--color-teal-600, #0d9488) 100%)',
              color: 'white',
              border: 'none',
              borderRadius: '50%',
              cursor: dragging?.type === 'button' ? 'grabbing' : 'grab',
              boxShadow: '0 10px 25px color-mix(in oklab, var(--color-emerald-500, #10b981) 40%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0'
            }}
          >
            <BotMessageSquare size={isMobile ? 28 : 34} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Hide the assistant until the page is refreshed"
            title="Hide. It comes back when you refresh the page."
            className="chatbot-hide"
            onClick={() => { setHidden('leaving'); setTimeout(() => setHidden(true), 250); }}
          >
            <span><X size={13} strokeWidth={2.5} aria-hidden /></span>
          </button>
        </div>
      )}

      <style jsx global>{`
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(30px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes popIn {
          from { opacity: 0; transform: scale(0); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes popOut {
          to { opacity: 0; transform: scale(0.4); }
        }
        /* The x: a finger can hit all 36px, but only the small circle shows. With a mouse it comes when you point at the icon. */
        .chatbot-hide {
          position: absolute; top: -11px; right: -11px;
          width: 36px; height: 36px; padding: 0;
          display: grid; place-items: center;
          border: 0; background: none; cursor: pointer;
        }
        .chatbot-hide span {
          width: 22px; height: 22px;
          display: grid; place-items: center;
          border-radius: 50%;
          background: rgb(15 23 42 / 0.72); color: #fff;
          backdrop-filter: blur(6px);
          transition: opacity 0.2s ease, transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.2s ease;
        }
        .chatbot-hide:hover span { background: rgb(15 23 42 / 0.95); transform: scale(1.12); }
        .chatbot-hide:active span { transform: scale(0.94); }
        .chatbot-hide:focus-visible { outline: none; }
        .chatbot-hide:focus-visible span { outline: 2px solid #fff; box-shadow: 0 0 0 4px #0f172a; }
        @media (hover: hover) {
          .chatbot-fab:not(:hover):not(:focus-within) .chatbot-hide span { opacity: 0; transform: scale(0.6); }
        }
        @keyframes bounce {
          0%, 60%, 100% { transform: translateY(0); opacity: 0.4; }
          30% { transform: translateY(-6px); opacity: 1; }
        }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }

        /* 📱 RESPONSIVE OVERRIDES FOR MOBILE 📱 */
        /* The JS handles most mobile logic, but we keep this just in case for older browsers */
        @media (max-width: 768px) {
          .chatbot-window {
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            width: 100% !important;
            height: 100% !important;
            height: 100dvh !important;
            border-radius: 0 !important;
            border: none !important;
          }
        }
      `}</style>
    </>
  );
}
