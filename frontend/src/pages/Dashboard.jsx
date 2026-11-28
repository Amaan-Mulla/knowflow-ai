import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import api from '../services/api';
import './Dashboard.css';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

// Convert bytes from the backend into a readable size (KB / MB)
function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) {
    return 'Unknown size';
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Format MongoDB createdAt dates for the UI
function formatUploadDate(dateValue) {
  if (!dateValue) {
    return 'Unknown date';
  }

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function Dashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [user, setUser] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload-related state
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadMessage, setUploadMessage] = useState('');
  const [uploadError, setUploadError] = useState('');

  // Document delete state
  const [deletingDocumentId, setDeletingDocumentId] = useState('');
  const [documentMessage, setDocumentMessage] = useState('');
  const [documentError, setDocumentError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        setLoading(true);
        setError('');

        // Fetch user, documents, and conversations together
        const [userResponse, documentsResponse, conversationsResponse] =
          await Promise.all([
            api.get('/auth/me'),
            api.get('/documents/all'),
            api.get('/chat/conversations'),
          ]);

        // ApiResponse shape: { statusCode, success, message, data }
        setUser(userResponse.data.data);
        setDocuments(documentsResponse.data.data || []);
        setConversations(conversationsResponse.data.data || []);
      } catch (err) {
        if (!err.response) {
          setError(
            'Unable to reach the server. Please check your connection and try again.',
          );
        } else {
          setError(
            err.response.data?.message ||
              'Failed to load dashboard data. Please try again.',
          );
        }
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
  }, []);

  function closeSidebar() {
    setSidebarOpen(false);
  }

  async function handleLogout() {
    if (loggingOut) {
      return;
    }

    setLoggingOut(true);

    try {
      // Invalidate the backend session (increments tokenVersion)
      await api.post('/auth/logout');
    } catch (err) {
      // Still clear local auth below — the client must leave the session
      console.error('Logout request failed:', err?.response?.data?.message || err.message);
    } finally {
      localStorage.removeItem('token');
      navigate('/login', { replace: true });
      setLoggingOut(false);
    }
  }

  // Open the hidden file picker when the upload area is clicked
  function openFilePicker() {
    if (uploading) {
      return;
    }

    fileInputRef.current?.click();
  }

  function validatePdfFile(file) {
    const isPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');

    if (!isPdf) {
      return 'Only PDF files are allowed.';
    }

    if (file.size > MAX_FILE_SIZE) {
      return 'File is too large. Maximum size is 10 MB.';
    }

    return '';
  }

  async function refreshDocuments() {
    const documentsResponse = await api.get('/documents/all');
    setDocuments(documentsResponse.data.data || []);
  }

  async function handleDeleteDocument(doc, event) {
    event.preventDefault();
    event.stopPropagation();

    const documentId = doc?._id;

    if (!documentId || deletingDocumentId || uploading) {
      return;
    }

    const name = doc.originalName || 'this document';
    const confirmed = window.confirm(
      `Delete "${name}"?\n\nThis permanently removes the PDF and its search data.`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setDeletingDocumentId(documentId);
      setDocumentMessage('');
      setDocumentError('');

      const response = await api.delete(`/documents/${documentId}`);

      // Only update UI after the API confirms success
      setDocuments((prev) => prev.filter((item) => item._id !== documentId));
      setDocumentMessage(
        response.data?.message || 'Document deleted successfully.',
      );
    } catch (err) {
      if (!err.response) {
        setDocumentError(
          'Unable to delete the document. Check your connection and try again.',
        );
      } else {
        setDocumentError(
          err.response.data?.message ||
            'Failed to delete the document. Please try again.',
        );
      }
    } finally {
      setDeletingDocumentId('');
    }
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0];

    // Allow selecting the same file again later
    event.target.value = '';

    setUploadMessage('');
    setUploadError('');
    setUploadProgress(0);
    setSelectedFile(null);

    if (!file) {
      return;
    }

    const validationError = validatePdfFile(file);

    if (validationError) {
      setUploadError(validationError);
      return;
    }

    setSelectedFile(file);
    await uploadPdf(file);
  }

  async function uploadPdf(file) {
    // Multer expects the field name "document"
    const formData = new FormData();
    formData.append('document', file);

    try {
      setUploading(true);
      setUploadError('');
      setUploadMessage('');
      setUploadProgress(0);

      // Do not force application/json here.
      // Setting Content-Type to false removes the default JSON header so the
      // browser can set multipart/form-data with the correct boundary.
      const response = await api.post('/documents/upload', formData, {
        headers: {
          'Content-Type': false,
        },
        onUploadProgress: (progressEvent) => {
          if (!progressEvent.total) {
            return;
          }

          const percent = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total,
          );
          setUploadProgress(percent);
        },
      });

      // Backend ApiResponse message, e.g. "Document uploaded and processed successfully"
      setUploadMessage(
        response.data?.message || 'Document uploaded successfully.',
      );
      setSelectedFile(null);
      setUploadProgress(100);

      // Refresh list + count from the backend
      await refreshDocuments();
    } catch (err) {
      if (!err.response) {
        setUploadError(
          'Unable to reach the server. Please check your connection and try again.',
        );
      } else {
        setUploadError(
          err.response.data?.message ||
            'Upload failed. Please try again.',
        );
      }
    } finally {
      setUploading(false);
    }
  }

  const totalDocuments = documents.length;
  const totalConversations = conversations.length;
  const userName = user?.name || 'there';

  return (
    <div className="dashboard-page">
      {/* Mobile overlay — closes the sidebar when tapped */}
      {sidebarOpen && (
        <button
          type="button"
          className="dashboard-overlay"
          aria-label="Close menu"
          onClick={closeSidebar}
        />
      )}

      <aside
        className={`dashboard-sidebar ${sidebarOpen ? 'is-open' : ''}`}
        aria-label="Main navigation"
      >
        <div className="dashboard-sidebar-top">
          <Link to="/dashboard" className="dashboard-brand" onClick={closeSidebar}>
            KnowFlow AI
          </Link>

          <nav className="dashboard-nav">
            <NavLink
              to="/dashboard"
              className={({ isActive }) =>
                `dashboard-nav-link ${isActive ? 'is-active' : ''}`
              }
              onClick={closeSidebar}
            >
              Dashboard
            </NavLink>

            <a
              href="#recent-documents"
              className="dashboard-nav-link"
              onClick={closeSidebar}
            >
              My Documents
            </a>

            <NavLink
              to="/chat"
              className={({ isActive }) =>
                `dashboard-nav-link ${isActive ? 'is-active' : ''}`
              }
              onClick={closeSidebar}
            >
              Chat
            </NavLink>
          </nav>
        </div>

        <button
          type="button"
          className="dashboard-logout"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? 'Logging out...' : 'Logout'}
        </button>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <button
            type="button"
            className="dashboard-menu-btn"
            aria-label="Open menu"
            onClick={() => setSidebarOpen(true)}
          >
            Menu
          </button>

          <p className="dashboard-topbar-label">Workspace</p>

          <button
            type="button"
            className="dashboard-ask-btn"
            onClick={() => navigate('/chat')}
          >
            Ask AI
          </button>
        </header>

        <main className="dashboard-content">
          {loading && (
            <p className="dashboard-status" role="status">
              Loading your dashboard...
            </p>
          )}

          {!loading && error && (
            <p className="dashboard-status dashboard-status-error" role="alert">
              {error}
            </p>
          )}

          {!loading && !error && (
            <>
              <section className="dashboard-welcome">
                <h1>Welcome back, {userName}</h1>
                <p>
                  Upload PDFs, track your library, and ask KnowFlow AI about your
                  documents.
                </p>
              </section>

              <section className="dashboard-stats" aria-label="Statistics">
                <article className="dashboard-stat-card">
                  <p className="dashboard-stat-label">Total Documents</p>
                  <p className="dashboard-stat-value">{totalDocuments}</p>
                </article>

                <article className="dashboard-stat-card">
                  <p className="dashboard-stat-label">Total Conversations</p>
                  <p className="dashboard-stat-value">{totalConversations}</p>
                </article>
              </section>

              <section className="dashboard-upload" aria-label="Upload PDF">
                {/* Hidden input — opened by clicking the upload area or button */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="dashboard-file-input"
                  onChange={handleFileChange}
                />

                <div
                  className={`dashboard-upload-box ${uploading ? 'is-uploading' : ''}`}
                  onClick={openFilePicker}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      openFilePicker();
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label="Choose a PDF file to upload"
                >
                  <p className="dashboard-upload-title">Upload a PDF</p>
                  <p className="dashboard-upload-text">
                    Drag and drop your file here, or choose a PDF from your
                    computer. Max size 10 MB.
                  </p>

                  <button
                    type="button"
                    className="dashboard-upload-btn"
                    disabled={uploading}
                    onClick={(event) => {
                      // Prevent the parent click from firing twice
                      event.stopPropagation();
                      openFilePicker();
                    }}
                  >
                    {uploading ? 'Uploading...' : 'Choose PDF'}
                  </button>

                  {selectedFile && !uploadMessage && (
                    <p className="dashboard-upload-selected">
                      Selected: {selectedFile.name}
                    </p>
                  )}

                  {uploading && (
                    <div className="dashboard-upload-progress" role="status">
                      <div className="dashboard-upload-progress-track">
                        <div
                          className="dashboard-upload-progress-bar"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                      <p className="dashboard-upload-progress-text">
                        Uploading... {uploadProgress}%
                      </p>
                    </div>
                  )}
                </div>

                {uploadMessage && (
                  <p
                    className="dashboard-status dashboard-status-success"
                    role="status"
                  >
                    {uploadMessage}
                  </p>
                )}

                {uploadError && (
                  <p
                    className="dashboard-status dashboard-status-error"
                    role="alert"
                  >
                    {uploadError}
                  </p>
                )}
              </section>

              <section
                id="recent-documents"
                className="dashboard-documents"
                aria-labelledby="recent-documents-heading"
              >
                <div className="dashboard-documents-header">
                  <h2 id="recent-documents-heading">My Recent Documents</h2>
                  <button
                    type="button"
                    className="dashboard-ask-btn dashboard-ask-btn-secondary"
                    onClick={() => navigate('/chat')}
                  >
                    Ask AI
                  </button>
                </div>

                {documentMessage && (
                  <p
                    className="dashboard-status dashboard-status-success"
                    role="status"
                  >
                    {documentMessage}
                  </p>
                )}

                {documentError && (
                  <p
                    className="dashboard-status dashboard-status-error"
                    role="alert"
                  >
                    {documentError}
                  </p>
                )}

                {documents.length === 0 ? (
                  <p className="dashboard-empty">
                    No documents yet. Upload a PDF to get started.
                  </p>
                ) : (
                  <ul className="dashboard-doc-list">
                    {documents.map((doc) => {
                      const isDeleting = deletingDocumentId === doc._id;

                      return (
                        <li key={doc._id} className="dashboard-doc-item">
                          <div className="dashboard-doc-info">
                            <p className="dashboard-doc-name">
                              {doc.originalName}
                            </p>
                            <p className="dashboard-doc-meta">
                              {formatFileSize(doc.fileSize)} · Uploaded{' '}
                              {formatUploadDate(doc.createdAt)}
                            </p>
                          </div>

                          <div className="dashboard-doc-actions">
                            <button
                              type="button"
                              className="dashboard-ask-btn dashboard-ask-btn-secondary dashboard-doc-ask"
                              onClick={() =>
                                navigate('/chat', {
                                  state: {
                                    documentId: doc._id,
                                    documentName: doc.originalName,
                                  },
                                })
                              }
                              disabled={Boolean(deletingDocumentId)}
                            >
                              Ask AI
                            </button>

                            <button
                              type="button"
                              className="dashboard-doc-delete"
                              aria-label={`Delete ${doc.originalName || 'document'}`}
                              title="Delete document"
                              onClick={(event) =>
                                handleDeleteDocument(doc, event)
                              }
                              disabled={
                                uploading || Boolean(deletingDocumentId)
                              }
                            >
                              {isDeleting ? (
                                '...'
                              ) : (
                                <svg
                                  className="dashboard-doc-delete-icon"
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
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default Dashboard;
