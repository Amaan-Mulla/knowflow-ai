import { Children, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import api from '../services/api';
import './Chat.css';

// Captures parentheticals; the citation parser below validates their contents.
const INLINE_CITATION_REGEX =
  /\(((?:[^()\n]|\([^()\n]*\))*)\)/g;

// Safe placeholder — no underscores, so Markdown will not split it
const CITATION_PLACEHOLDER_REGEX = /%%KFCITE(\d+)%%/g;

function formatConversationDate(dateValue) {
  if (!dateValue) {
    return '';
  }

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function findMatchingSource(fileName, pageNumber, sources) {
  const normalizedName = String(fileName || '')
    .trim()
    .toLowerCase();
  const page = Number(pageNumber);

  if (!Number.isSafeInteger(page)) {
    return null;
  }

  const matches = (sources || []).filter((source) => {
    const sourceName = String(source.fileName || '')
      .trim()
      .toLowerCase();

    return (
      Boolean(source.documentId) &&
      (!normalizedName || sourceName === normalizedName) &&
      Number(source.pageNumber) === page
    );
  });

  return matches.length === 1 ? matches[0] : null;
}

function parseCitationBody(body) {
  const match = body.match(/^(?:(.+?\.pdf)\s*,\s*)?pages?\s+(.+)$/i);

  if (!match) {
    return null;
  }

  const pageRanges = [];

  for (const pageReference of match[2].split(
    /\s*,\s*(?:and\s+)?|\s+and\s+/i,
  )) {
    const pageMatch = pageReference
      .trim()
      .match(/^(\d+)(?:\s*[-\u2013]\s*(\d+))?$/);

    if (!pageMatch) {
      return null;
    }

    const startPage = Number(pageMatch[1]);
    const endPage = Number(pageMatch[2] || pageMatch[1]);

    if (
      !Number.isSafeInteger(startPage) ||
      !Number.isSafeInteger(endPage) ||
      endPage < startPage
    ) {
      return null;
    }

    pageRanges.push({ startPage, endPage });
  }

  return pageRanges.length > 0
    ? { fileName: match[1]?.trim() || null, pageRanges }
    : null;
}

function expandCitationPages(pageRanges, maxPageCount) {
  const pageNumbers = new Set();

  for (const { startPage, endPage } of pageRanges) {
    const rangeSize = endPage - startPage + 1;

    if (!Number.isSafeInteger(rangeSize) || rangeSize > maxPageCount) {
      return null;
    }

    for (let pageNumber = startPage; pageNumber <= endPage; pageNumber += 1) {
      pageNumbers.add(pageNumber);

      if (pageNumbers.size > maxPageCount) {
        return null;
      }
    }
  }

  return [...pageNumbers].sort((pageA, pageB) => pageA - pageB);
}

// Match citations on the RAW answer string BEFORE Markdown parsing.
// Matched citations become placeholders that Markdown cannot break apart.
function prepareMarkdownWithCitations(content, sources) {
  const citationMap = [];

  INLINE_CITATION_REGEX.lastIndex = 0;

  const processedContent = String(content || '').replace(
    INLINE_CITATION_REGEX,
    (fullMatch, citationBody) => {
      const citation = parseCitationBody(citationBody);

      if (!citation) {
        return fullMatch;
      }

      const pageNumbers = expandCitationPages(
        citation.pageRanges,
        (sources || []).length,
      );

      if (!pageNumbers) {
        return fullMatch;
      }

      const resolvedCitations = pageNumbers.map((pageNumber) => ({
        pageNumber,
        source: findMatchingSource(citation.fileName, pageNumber, sources),
      }));

      if (
        resolvedCitations.length === 0 ||
        resolvedCitations.some(({ source }) => !source)
      ) {
        return fullMatch;
      }

      return resolvedCitations
        .map(({ pageNumber, source }) => {
          const index = citationMap.length;
          const label =
            resolvedCitations.length === 1
              ? fullMatch
              : citation.fileName
                ? `(${citation.fileName}, page ${pageNumber})`
                : `(Page ${pageNumber})`;

          citationMap.push({ source, label });

          return `%%KFCITE${index}%%`;
        })
        .join(' ');
    },
  );

  return { processedContent, citationMap };
}

function renderTextWithPlaceholders(
  text,
  citationMap,
  onOpenSource,
  openingSourceKey,
  keyPrefix = 'citation',
) {
  const nodes = [];
  let lastIndex = 0;
  let matchIndex = 0;

  CITATION_PLACEHOLDER_REGEX.lastIndex = 0;

  let match = CITATION_PLACEHOLDER_REGEX.exec(text);

  while (match) {
    const start = match.index;

    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start));
    }

    const citation = citationMap[Number(match[1])];

    if (citation?.source) {
      const sourceKey = `${citation.source.documentId}-${citation.source.pageNumber ?? 'na'}`;
      const isOpening = openingSourceKey === sourceKey;

      nodes.push(
        <button
          key={`${keyPrefix}-${matchIndex}`}
          type="button"
          className="chat-inline-citation"
          onClick={() => onOpenSource(citation.source)}
          disabled={Boolean(openingSourceKey)}
          title="Open this PDF source"
        >
          {isOpening ? 'Opening PDF...' : citation.label}
        </button>,
      );
    } else {
      nodes.push(match[0]);
    }

    lastIndex = start + match[0].length;
    matchIndex += 1;
    match = CITATION_PLACEHOLDER_REGEX.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : text;
}

function renderChildrenWithPlaceholders(
  children,
  citationMap,
  onOpenSource,
  openingSourceKey,
) {
  return Children.map(children, (child, index) => {
    if (typeof child === 'string') {
      return renderTextWithPlaceholders(
        child,
        citationMap,
        onOpenSource,
        openingSourceKey,
        `md-${index}`,
      );
    }

    return child;
  });
}

function createMarkdownComponents(citationMap, onOpenSource, openingSourceKey) {
  const wrapTag = (Tag) =>
    function MarkdownTag({ children, ...props }) {
      return (
        <Tag {...props}>
          {renderChildrenWithPlaceholders(
            children,
            citationMap,
            onOpenSource,
            openingSourceKey,
          )}
        </Tag>
      );
    };

  return {
    p: wrapTag('p'),
    li: wrapTag('li'),
    strong: wrapTag('strong'),
    em: wrapTag('em'),
    h1: wrapTag('h1'),
    h2: wrapTag('h2'),
    h3: wrapTag('h3'),
  };
}

function AssistantMarkdown({
  content,
  sources,
  onOpenSource,
  openingSourceKey,
}) {
  const { processedContent, citationMap } = prepareMarkdownWithCitations(
    content,
    sources,
  );

  return (
    <ReactMarkdown
      components={createMarkdownComponents(
        citationMap,
        onOpenSource,
        openingSourceKey,
      )}
    >
      {processedContent}
    </ReactMarkdown>
  );
}

function Chat() {
  const navigate = useNavigate();
  const location = useLocation();
  const messagesEndRef = useRef(null);

  // Optional document scope from Dashboard navigation state
  const documentId = location.state?.documentId || null;
  const documentName = location.state?.documentName || null;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');

  const [listLoading, setListLoading] = useState(true);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [listNotice, setListNotice] = useState('');
  const [openingSourceKey, setOpeningSourceKey] = useState('');
  const [deletingConversationId, setDeletingConversationId] = useState('');

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function loadConversations() {
    try {
      setListLoading(true);
      setListError('');
      setListNotice('');

      const response = await api.get('/chat/conversations');
      setConversations(response.data.data || []);
    } catch (err) {
      if (!err.response) {
        setListError('Unable to load conversations. Check your connection.');
      } else {
        setListError(
          err.response.data?.message || 'Failed to load conversations.',
        );
      }
    } finally {
      setListLoading(false);
    }
  }

  async function openConversation(conversationId) {
    if (!conversationId || sending) {
      return;
    }

    try {
      setConversationLoading(true);
      setError('');
      setActiveConversationId(conversationId);
      setSidebarOpen(false);

      const response = await api.get(`/chat/conversations/${conversationId}`);
      const conversation = response.data.data;

      // Load persisted sources when present (old messages may have [])
      const history = (conversation.messages || []).map((message) => ({
        role: message.role,
        content: message.content,
        sources: message.sources || [],
      }));

      setMessages(history);
    } catch (err) {
      if (!err.response) {
        setError('Unable to load this conversation. Check your connection.');
      } else {
        setError(
          err.response.data?.message || 'Failed to load conversation.',
        );
      }
    } finally {
      setConversationLoading(false);
    }
  }

  function startNewChat() {
    setActiveConversationId(null);
    setMessages([]);
    setQuestion('');
    setError('');
    setOpeningSourceKey('');
    setSidebarOpen(false);
  }

  async function handleDeleteConversation(conversation, event) {
    event.stopPropagation();
    event.preventDefault();

    const conversationId = conversation?._id;

    if (!conversationId || deletingConversationId || sending) {
      return;
    }

    const title = conversation.title || 'this conversation';
    const confirmed = window.confirm(
      `Delete "${title}"?\n\nThis removes the chat history only. Your PDFs are not deleted.`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setDeletingConversationId(conversationId);
      setListError('');
      setListNotice('');

      await api.delete(`/chat/conversations/${conversationId}`);

      setConversations((prev) =>
        prev.filter((item) => item._id !== conversationId),
      );

      // If the open chat was deleted, reset to a blank New Chat
      if (activeConversationId === conversationId) {
        startNewChat();
      }

      setListNotice('Conversation deleted.');
    } catch (err) {
      if (!err.response) {
        setListError('Unable to delete conversation. Check your connection.');
      } else {
        setListError(
          err.response.data?.message || 'Failed to delete conversation.',
        );
      }
    } finally {
      setDeletingConversationId('');
    }
  }

  // Open an authenticated PDF in a new tab at the cited page
  async function openSourcePdf(source) {
    const sourceDocumentId = source?.documentId;
    const pageNumber = source?.pageNumber;

    if (!sourceDocumentId) {
      setError('This source is missing a document ID.');
      return;
    }

    const sourceKey = `${sourceDocumentId}-${pageNumber ?? 'na'}`;

    // Open the tab during the click (user gesture) so popup blockers allow it.
    // We set the PDF URL after the authenticated blob download finishes.
    const previewWindow = window.open('about:blank', '_blank');

    if (!previewWindow) {
      setError(
        'Your browser blocked the PDF tab. Please allow popups for KnowFlow AI and try again.',
      );
      return;
    }

    try {
      setError('');
      setOpeningSourceKey(sourceKey);
      previewWindow.document.title = 'Loading PDF...';

      const response = await api.get(`/documents/${sourceDocumentId}/file`, {
        responseType: 'blob',
      });

      const pdfBlob = new Blob([response.data], { type: 'application/pdf' });
      const objectUrl = URL.createObjectURL(pdfBlob);
      const pageFragment =
        pageNumber != null && pageNumber !== ''
          ? `#page=${pageNumber}`
          : '';

      previewWindow.location.href = `${objectUrl}${pageFragment}`;

      // Give the browser time to load the blob before revoking the URL
      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 60000);
    } catch (err) {
      previewWindow.close();

      if (!err.response) {
        setError('Unable to open the PDF. Check your connection and try again.');
      } else {
        let backendMessage = 'Failed to open this PDF source. Please try again.';

        // With responseType: 'blob', error bodies also arrive as Blobs
        if (err.response.data instanceof Blob) {
          try {
            const text = await err.response.data.text();
            const json = JSON.parse(text);
            if (json?.message) {
              backendMessage = json.message;
            }
          } catch {
            // Keep the fallback message
          }
        } else if (err.response.data?.message) {
          backendMessage = err.response.data.message;
        }

        setError(backendMessage);
      }
    } finally {
      setOpeningSourceKey('');
    }
  }

  async function handleSend(event) {
    event.preventDefault();

    const trimmed = question.trim();

    if (!trimmed || sending) {
      return;
    }

    setError('');
    setSending(true);

    // Show the user message immediately for better UX
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: trimmed, sources: [] },
    ]);
    setQuestion('');

    try {
      const payload = { question: trimmed };

      if (activeConversationId) {
        payload.conversationId = activeConversationId;
      }

      // Document-scoped chat when navigated from Dashboard with a document
      if (documentId) {
        payload.documentId = documentId;
      }

      const response = await api.post('/chat/ask', payload);
      const data = response.data.data;

      const wasNewConversation = !activeConversationId;

      setActiveConversationId(data.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer,
          sources: data.sources || [],
        },
      ]);

      // Keep sidebar in sync after a new chat is created or an existing one updates
      await loadConversations();

      if (wasNewConversation) {
        setActiveConversationId(data.conversationId);
      }
    } catch (err) {
      // Remove the optimistic user message if the request failed
      setMessages((prev) => {
        if (prev.length === 0) {
          return prev;
        }

        const next = [...prev];
        const last = next[next.length - 1];

        if (last?.role === 'user' && last.content === trimmed) {
          next.pop();
        }

        return next;
      });

      setQuestion(trimmed);

      if (!err.response) {
        setError('Unable to reach the server. Please try again.');
      } else {
        setError(
          err.response.data?.message || 'Failed to get an answer. Please try again.',
        );
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chat-page">
      {sidebarOpen && (
        <button
          type="button"
          className="chat-overlay"
          aria-label="Close conversations"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`chat-sidebar ${sidebarOpen ? 'is-open' : ''}`}
        aria-label="Conversations"
      >
        <div className="chat-sidebar-top">
          <Link to="/dashboard" className="chat-brand">
            KnowFlow AI
          </Link>

          <nav className="chat-nav">
            <NavLink
              to="/dashboard"
              className={({ isActive }) =>
                `chat-nav-link ${isActive ? 'is-active' : ''}`
              }
            >
              Dashboard
            </NavLink>
            <NavLink
              to="/chat"
              className={({ isActive }) =>
                `chat-nav-link ${isActive ? 'is-active' : ''}`
              }
            >
              Chat
            </NavLink>
          </nav>

          <button
            type="button"
            className="chat-new-btn"
            onClick={startNewChat}
            disabled={sending}
          >
            New chat
          </button>
        </div>

        <div className="chat-conversation-list-wrap">
          <p className="chat-conversation-label">Previous chats</p>

          {listLoading && (
            <p className="chat-sidebar-status">Loading conversations...</p>
          )}

          {!listLoading && listError && (
            <p className="chat-sidebar-status chat-sidebar-status-error">
              {listError}
            </p>
          )}

          {!listLoading && listNotice && (
            <p className="chat-sidebar-status chat-sidebar-status-success">
              {listNotice}
            </p>
          )}

          {!listLoading && conversations.length === 0 && (
            <p className="chat-sidebar-status">
              No conversations yet. Ask a question to start.
            </p>
          )}

          {!listLoading && conversations.length > 0 && (
            <ul className="chat-conversation-list">
              {conversations.map((conversation) => {
                const isDeleting =
                  deletingConversationId === conversation._id;

                return (
                  <li key={conversation._id} className="chat-conversation-row">
                    <button
                      type="button"
                      className={`chat-conversation-item ${
                        activeConversationId === conversation._id
                          ? 'is-active'
                          : ''
                      }`}
                      onClick={() => openConversation(conversation._id)}
                      disabled={
                        sending ||
                        conversationLoading ||
                        Boolean(deletingConversationId)
                      }
                    >
                      <span className="chat-conversation-title">
                        {conversation.title || 'Untitled chat'}
                      </span>
                      <span className="chat-conversation-date">
                        {formatConversationDate(
                          conversation.updatedAt || conversation.createdAt,
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="chat-conversation-delete"
                      aria-label={`Delete ${conversation.title || 'conversation'}`}
                      title="Delete conversation"
                      onClick={(event) =>
                        handleDeleteConversation(conversation, event)
                      }
                      disabled={
                        sending ||
                        conversationLoading ||
                        Boolean(deletingConversationId)
                      }
                    >
                      {isDeleting ? (
                        '...'
                      ) : (
                        <svg
                          className="chat-conversation-delete-icon"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <path
                            fill="currentColor"
                            d="M9 3h6a1 1 0 0 1 1 1v1h4v2h-1v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7H4V5h4V4a1 1 0 0 1 1-1zm1 2v0h4V5h-4zm-2 4v10h2V9H8zm4 0v10h2V9h-2zm4 0v10h2V9h-2z"
                          />
                        </svg>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <div className="chat-main">
        <header className="chat-topbar">
          <button
            type="button"
            className="chat-menu-btn"
            aria-label="Open conversations"
            onClick={() => setSidebarOpen(true)}
          >
            Chats
          </button>

          <div className="chat-topbar-text">
            <h1>Chat</h1>
            <p>
              {documentName
                ? `Asking about: ${documentName}`
                : 'General chat across your documents'}
            </p>
          </div>

          <button
            type="button"
            className="chat-dashboard-btn"
            onClick={() => navigate('/dashboard')}
          >
            Dashboard
          </button>
        </header>

        <div className="chat-messages" aria-live="polite">
          {conversationLoading && (
            <p className="chat-status">Loading conversation...</p>
          )}

          {!conversationLoading && messages.length === 0 && !sending && (
            <div className="chat-empty">
              <h2>Ask KnowFlow AI</h2>
              <p>
                {documentName
                  ? `Ask a question about "${documentName}".`
                  : 'Ask a question about your uploaded PDFs.'}
              </p>
            </div>
          )}

          {!conversationLoading &&
            messages.map((message, index) => (
              <article
                key={`${message.role}-${index}`}
                className={`chat-bubble chat-bubble-${message.role}`}
              >
                <p className="chat-bubble-role">
                  {message.role === 'user' ? 'You' : 'KnowFlow AI'}
                </p>

                {message.role === 'assistant' ? (
                  <div className="chat-bubble-content chat-markdown">
                    <AssistantMarkdown
                      content={message.content}
                      sources={message.sources || []}
                      onOpenSource={openSourcePdf}
                      openingSourceKey={openingSourceKey}
                    />
                  </div>
                ) : (
                  <p className="chat-bubble-content">{message.content}</p>
                )}

                {message.role === 'assistant' &&
                  Array.isArray(message.sources) &&
                  message.sources.length > 0 && (
                    <div className="chat-sources">
                      <p className="chat-sources-label">Sources</p>
                      <ul>
                        {message.sources.map((source, sourceIndex) => {
                          const sourceKey = `${source.documentId}-${source.pageNumber ?? 'na'}`;
                          const isOpening = openingSourceKey === sourceKey;

                          return (
                            <li
                              key={`${source.documentId}-${source.pageNumber}-${sourceIndex}`}
                            >
                              <button
                                type="button"
                                className="chat-source-link"
                                onClick={() => openSourcePdf(source)}
                                disabled={Boolean(openingSourceKey)}
                              >
                                {isOpening
                                  ? 'Opening PDF...'
                                  : `${source.fileName || 'Unknown document'}${
                                      source.pageNumber != null
                                        ? ` · Page ${source.pageNumber}`
                                        : ''
                                    }`}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
              </article>
            ))}

          {sending && (
            <article className="chat-bubble chat-bubble-assistant chat-bubble-loading">
              <p className="chat-bubble-role">KnowFlow AI</p>
              <p className="chat-bubble-content">Thinking...</p>
            </article>
          )}

          {error && (
            <p className="chat-status chat-status-error" role="alert">
              {error}
            </p>
          )}

          <div ref={messagesEndRef} />
        </div>

        <form className="chat-composer" onSubmit={handleSend}>
          <label htmlFor="chat-question" className="chat-sr-only">
            Ask a question
          </label>
          <textarea
            id="chat-question"
            className="chat-input"
            rows={2}
            placeholder={
              documentName
                ? `Ask about ${documentName}...`
                : 'Ask a question about your documents...'
            }
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                handleSend(event);
              }
            }}
            disabled={sending || conversationLoading}
          />
          <button
            type="submit"
            className="chat-send-btn"
            disabled={sending || conversationLoading || !question.trim()}
          >
            {sending ? 'Sending...' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default Chat;
