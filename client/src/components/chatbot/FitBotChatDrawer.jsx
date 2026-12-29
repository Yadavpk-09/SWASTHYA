// client/src/components/chatbot/FitBotChatDrawer.jsx
import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Send,
  Bot,
  Sparkles,
  Trash2,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { api } from '../../services/api.js';

const INITIAL_MESSAGE = {
  sender: 'bot',
  text: "Namaste! I'm your **SWASTHYA AI Coach**. Ask me anything.",
  category: 'Welcome',
  source: 'system'
};

// Safe inline Markdown renderer (bold, italic, inline code) — no dangerouslySetInnerHTML
function renderInline(text) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIdx = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={match.index} style={{ color: '#ffffff', fontWeight: 700 }}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={match.index}
          style={{
            background: 'rgba(15, 23, 42, 0.85)',
            color: '#67e8f9',
            padding: '1px 5px',
            borderRadius: '4px',
            fontSize: '0.8em'
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={match.index} style={{ color: '#cbd5e1' }}>{token.slice(1, -1)}</em>);
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

function FormattedMessage({ text }) {
  const lines = String(text || '').split('\n');
  const blocks = [];
  let listItems = [];
  let listType = null;
  let tableRows = [];

  const flushTable = (keyBase) => {
    if (tableRows.length === 0) return;
    const headerRow = tableRows[0];
    const bodyRows = tableRows.slice(1).filter((r) => !r.every((c) => /^[-:\s]+$/.test(c)));
    blocks.push(
      <div key={`tbl-${keyBase}`} style={{ overflowX: 'auto', margin: '8px 0' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
          <thead>
            <tr>
              {headerRow.map((cell, ci) => (
                <th
                  key={ci}
                  style={{
                    textAlign: 'left',
                    padding: '6px 8px',
                    borderBottom: '1px solid rgba(16, 185, 129, 0.4)',
                    color: '#6ee7b7',
                    fontWeight: 700,
                    whiteSpace: 'nowrap'
                  }}
                >
                  {renderInline(cell)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    style={{
                      padding: '5px 8px',
                      borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                      verticalAlign: 'top'
                    }}
                  >
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    tableRows = [];
  };

  const flushList = (keyBase) => {
    if (listItems.length === 0) return;
    if (listType === 'ol') {
      blocks.push(
        <ol key={`ol-${keyBase}`} style={{ margin: '4px 0 8px 18px', padding: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
          {listItems.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${keyBase}`} style={{ margin: '4px 0 8px 18px', padding: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
          {listItems.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ul>
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(i);
      flushTable(i);
      return;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      flushList(i);
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      tableRows.push(cells);
      return;
    } else {
      flushTable(i);
    }

    if (/^-{3,}$/.test(line)) {
      flushList(i);
      blocks.push(<hr key={`hr-${i}`} style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.12)', margin: '8px 0' }} />);
      return;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)/);
    if (headingMatch) {
      flushList(i);
      blocks.push(
        <div key={`h-${i}`} style={{ fontWeight: 700, color: '#6ee7b7', fontSize: '0.88rem', margin: '8px 0 4px' }}>
          {renderInline(headingMatch[1])}
        </div>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)/);
    if (bulletMatch) {
      if (listType !== 'ul') {
        flushList(i);
        listType = 'ul';
      }
      listItems.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+\.\s+(.+)/);
    if (orderedMatch) {
      if (listType !== 'ol') {
        flushList(i);
        listType = 'ol';
      }
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(i);
    blocks.push(
      <p key={`p-${i}`} style={{ margin: '0 0 6px' }}>
        {renderInline(line)}
      </p>
    );
  });

  flushList('end');
  flushTable('end');

  return <div>{blocks}</div>;
}

export const FitBotChatDrawer = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [inputVal, setInputVal] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [llmStatus, setLlmStatus] = useState({ configured: false, providerLabel: 'Knowledge Base', model: null });
  const chatEndRef = useRef(null);

  const suggestedChips = [
    'Build a 4-day fat loss plan for a beginner with mild knee pain',
    'High-protein Indian vegetarian full-day meal plan (~1800 kcal)',
    'Compare Box Breathing vs 4-7-8 vs Anulom Vilom for exam stress',
    'Best yoga sequence to fix desk posture & lower back stiffness'
  ];

  useEffect(() => {
    if (!isOpen) return;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    api.chat.getStatus()
      .then((status) => {
        if (status) setLlmStatus(status);
      })
      .catch(() => { });
  }, [isOpen]);

  const handleClearChat = () => {
    setMessages([INITIAL_MESSAGE]);
  };

  const handleSend = async (textToSend) => {
    const query = (textToSend ?? inputVal).trim();
    if (!query || isTyping) return;

    const userMsg = { sender: 'user', text: query };
    const nextHistory = [...messages.filter((m) => m.source !== 'system'), userMsg].slice(-10);

    setMessages((prev) => [...prev, userMsg]);
    setInputVal('');
    setIsTyping(true);

    try {
      const res = await api.chat.ask(query, nextHistory);
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: res.reply,
          category: res.category,
          source: res.source,
          providerLabel: res.providerLabel,
          model: res.model,
          fallbackReason: res.fallbackReason,
          personalized: res.personalized,
          disclaimer: res.disclaimer || 'General guidance only, not medical advice.'
        }
      ]);
      if (res.source === 'llm') {
        setLlmStatus({
          configured: true,
          provider: res.provider,
          providerLabel: res.providerLabel,
          model: res.model
        });
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: "I'm having trouble retrieving that answer right now. Please try again or explore our Exercise & Yoga libraries!",
          category: 'Error',
          source: 'error'
        }
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <>
      {/* Floating Launcher Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        style={{
          position: 'fixed',
          bottom: 'clamp(16px, 3vw, 24px)',
          right: 'clamp(16px, 3vw, 24px)',
          width: '54px',
          height: '54px',
          borderRadius: '50%',
          background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
          border: 'none',
          boxShadow: '0 8px 24px rgba(16, 185, 129, 0.45)',
          color: '#ffffff',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 90,
          transition: 'transform 0.2s ease'
        }}
        className="hover-scale"
        title="Ask SWASTHYA AI Coach"
      >
        {isOpen ? <X size={24} /> : <Bot size={26} />}
      </button>

      {/* Drawer */}
      {isOpen && (
        <div style={{
          position: 'fixed',
          bottom: 'clamp(76px, 10vw, 88px)',
          right: 'clamp(10px, 3vw, 24px)',
          width: isExpanded ? '560px' : '400px',
          maxWidth: 'calc(100vw - 20px)',
          height: isExpanded ? '660px' : '540px',
          maxHeight: 'calc(100vh - 105px)',
          background: '#0d1424',
          border: '1px solid var(--border-glass-bright)',
          borderRadius: '18px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 95,
          overflow: 'hidden',
          transition: 'width 0.2s ease, height 0.2s ease'
        }}>
          {/* Header */}
          <div style={{
            padding: '14px 16px',
            background: 'rgba(15, 23, 42, 0.85)',
            borderBottom: '1px solid var(--border-glass)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: llmStatus.configured ? 'rgba(16, 185, 129, 0.22)' : 'rgba(56, 189, 248, 0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                {llmStatus.configured
                  ? <Sparkles size={17} color="var(--emerald-primary)" />
                  : <Bot size={18} color="#38bdf8" />}
              </div>
              <div style={{ minWidth: 0 }}>
                <h4 style={{ fontSize: '0.95rem', color: '#f8fafc', margin: 0 }}>SWASTHYA AI Coach</h4>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
              <button
                type="button"
                onClick={handleClearChat}
                title="Clear conversation"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '5px',
                  borderRadius: '6px'
                }}
              >
                <Trash2 size={16} />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                title={isExpanded ? 'Compact view' : 'Expand view'}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '5px',
                  borderRadius: '6px'
                }}
              >
                {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '5px',
                  borderRadius: '6px'
                }}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Messages list */}
          <div style={{
            flex: 1,
            overflowY: 'auto',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: m.sender === 'user' ? 'flex-end' : 'flex-start',
                  gap: '4px'
                }}
              >
                <div style={{
                  display: 'flex',
                  gap: '8px',
                  maxWidth: m.sender === 'user' ? '82%' : '92%'
                }}>
                  {m.sender === 'bot' && (
                    <div style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      background: m.source === 'llm' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(56, 189, 248, 0.16)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: '2px'
                    }}>
                      {m.source === 'llm'
                        ? <Sparkles size={12} color="var(--emerald-primary)" />
                        : <Bot size={13} color="#7dd3fc" />}
                    </div>
                  )}

                  <div style={{
                    background: m.sender === 'user' ? 'var(--emerald-primary)' : 'rgba(255, 255, 255, 0.06)',
                    color: m.sender === 'user' ? '#ffffff' : '#e2e8f0',
                    border: m.sender === 'user' ? 'none' : '1px solid var(--border-glass)',
                    padding: '10px 14px',
                    borderRadius: m.sender === 'user' ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                    fontSize: '0.84rem',
                    lineHeight: 1.5
                  }}>
                    {m.sender === 'bot' ? <FormattedMessage text={m.text} /> : m.text}
                  </div>
                </div>

                {m.sender === 'bot' && m.source && m.source !== 'system' && m.source !== 'error' && (
                  <div style={{
                    paddingLeft: '32px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.67rem',
                    color: 'var(--text-muted)'
                  }}>
                    <span>
                      {m.source === 'llm'
                        ? `${m.providerLabel}${m.model ? ` · ${m.model}` : ''}`
                        : (m.fallbackReason ? `Knowledge Base (${m.fallbackReason})` : 'Knowledge Base')}
                    </span>
                    {m.personalized && (
                      <span style={{
                        padding: '1px 6px',
                        borderRadius: '999px',
                        background: 'rgba(16, 185, 129, 0.14)',
                        color: '#6ee7b7',
                        fontWeight: 600
                      }}>
                        Personalized
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}

            {isTyping && (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.75rem', paddingLeft: '4px' }}>
                <Sparkles size={14} color="var(--emerald-primary)" />
                <span>{llmStatus.configured ? `Thinking with ${llmStatus.providerLabel}...` : 'Thinking...'}</span>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Quick Prompts */}
          <div className="scroll-x-touch" style={{
            padding: '8px 12px',
            borderTop: '1px solid var(--border-glass)',
            background: 'rgba(11, 16, 28, 0.6)',
            display: 'flex',
            gap: '6px'
          }}>
            {suggestedChips.map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSend(chip)}
                style={{
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '999px',
                  padding: '4px 10px',
                  fontSize: '0.72rem',
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer'
                }}
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Input form */}
          <div style={{
            padding: '12px',
            background: 'rgba(15, 23, 42, 0.9)',
            borderTop: '1px solid var(--border-glass)',
            display: 'flex',
            gap: '8px'
          }}>
            <input
              type="text"
              placeholder="Ask any complex fitness, yoga, or nutrition question..."
              className="input-field"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              style={{ padding: '8px 12px', fontSize: '0.85rem' }}
            />
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={!inputVal.trim() || isTyping}
              className="btn-primary"
              style={{ padding: '8px 14px' }}
            >
              <Send size={15} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
