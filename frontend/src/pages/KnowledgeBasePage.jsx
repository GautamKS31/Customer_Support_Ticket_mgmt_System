import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Plus, Search, CheckCircle2, Tag } from 'lucide-react';
import { createKbArticleApi, getKbArticlesApi } from '../api/kbApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Modal from '../components/common/Modal';
import EmptyState from '../components/common/EmptyState';
import { USER_ROLES } from '../utils/constants';

const INITIAL_ARTICLE = {
  title: '',
  category: 'Login & Access',
  tags: '',
  summary: '',
  content: '',
  resolutionSteps: '',
};

const KnowledgeBasePage = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [articles, setArticles] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(INITIAL_ARTICLE);
  const [submitting, setSubmitting] = useState(false);

  const canAuthor =
    user?.role === USER_ROLES.SUPPORT_AGENT ||
    user?.role === USER_ROLES.MANAGER;

  const fetchArticles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getKbArticlesApi({
        search: search.trim() || undefined,
      });
      setArticles(res.data?.articles || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [search, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchArticles();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchArticles]);

  const handleCreateArticle = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await createKbArticleApi(form);
      showToast(res.message, 'success');
      setForm(INITIAL_ARTICLE);
      setIsModalOpen(false);
      fetchArticles();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="welcome-banner">
        <div>
          <h1>Knowledge Base &amp; Help Articles</h1>
          <p>
            Verified troubleshooting guides used for instant customer
            self-service AND grounded into SupportDesk AI reply drafts.
          </p>
        </div>
        {canAuthor && (
          <button
            type="button"
            className="btn-banner-cta"
            onClick={() => setIsModalOpen(true)}
          >
            <Plus size={16} />
            New Help Article
          </button>
        )}
      </div>

      <div className="filter-bar">
        <div className="filter-search">
          <Search size={16} className="filter-search-icon" />
          <input
            type="text"
            placeholder="Search help articles by code (KB-101), topic, tag, or error code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="panel-loading">Loading help articles...</div>
      ) : articles.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No help articles found"
          description="Try another keyword or publish a new troubleshooting guide."
        />
      ) : (
        <div className="kb-grid">
          {articles.map((art) => (
            <article key={art._id} className="kb-card">
              <div className="kb-card-top">
                <span className="ticket-num-lg">{art.articleCode}</span>
                <span className="badge badge-channel">{art.category}</span>
              </div>
              <h3>{art.title}</h3>
              <p className="kb-summary">{art.summary}</p>
              <p className="kb-content">{art.content}</p>

              {art.resolutionSteps?.length > 0 && (
                <div className="kb-steps">
                  <strong>Resolution Steps:</strong>
                  <ol>
                    {art.resolutionSteps.map((step, i) => (
                      <li key={i}>
                        <CheckCircle2
                          size={13}
                          color="#059669"
                          style={{ flexShrink: 0, marginTop: '3px' }}
                        />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {art.tags?.length > 0 && (
                <div className="kb-tags">
                  <Tag size={12} color="#64748b" />
                  {art.tags.map((tag) => (
                    <span key={tag} className="kb-tag">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Publish Help Article"
        subtitle="New articles are immediately indexed by SupportDesk AI and Customer Deflection."
      >
        <form onSubmit={handleCreateArticle}>
          <div className="form-group">
            <label className="form-label">Article Title *</label>
            <input
              type="text"
              className="form-input form-input-plain"
              placeholder="e.g., Fixing Submission Error 422 on Large Forms"
              value={form.title}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, title: e.target.value }))
              }
              required
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Category *</label>
              <input
                type="text"
                className="form-input form-input-plain"
                placeholder="Login & Access, Submission Error..."
                value={form.category}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, category: e.target.value }))
                }
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Tags (comma separated)</label>
              <input
                type="text"
                className="form-input form-input-plain"
                placeholder="login, 401, session, otp"
                value={form.tags}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, tags: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Short Summary *</label>
            <input
              type="text"
              className="form-input form-input-plain"
              placeholder="One-line explanation shown to customers and AI..."
              value={form.summary}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, summary: e.target.value }))
              }
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Root Cause / Details *</label>
            <textarea
              rows={3}
              className="form-textarea"
              placeholder="Explain why this issue occurs..."
              value={form.content}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, content: e.target.value }))
              }
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Resolution Steps (one step per line)
            </label>
            <textarea
              rows={4}
              className="form-textarea"
              placeholder={'Clear browser cache and cookies.\nReset your password.\nRetry signing in.'}
              value={form.resolutionSteps}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  resolutionSteps: e.target.value,
                }))
              }
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              style={{ width: 'auto', padding: '10px 20px' }}
              disabled={submitting}
            >
              {submitting ? 'Publishing...' : 'Publish Article'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default KnowledgeBasePage;
