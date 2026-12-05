import React, { useEffect, useMemo, useState } from 'react';
import { Container, Row, Col, Card } from 'react-bootstrap';
import { Bell, Check, Download, ExternalLink, FileText, FolderOpen, Pin, Search } from 'lucide-react';
import TitleJumbotron from '../components/Title_Jumbotron';
import ButtonWithIcon from '../components/ui/ButtonWithIcon';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import { fetchPublicOfficialDocuments, getWebsiteDocumentUrl, isSupabaseConfigured } from '../lib/supabaseClient';
import './Downloads.scss';

// Static fallback downloads if needed; live notices & files come from Supabase official_documents.
export const DOWNLOAD_ITEMS = [];

const formatFileSize = (bytes) => {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
};

const formatDocDate = (iso) => {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const Downloads = () => {
  const [activeCategory, setActiveCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [downloadedId, setDownloadedId] = useState(null);
  const [remoteDocs, setRemoteDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(Boolean(isSupabaseConfigured));
  const [docsError, setDocsError] = useState('');
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setDocsError('Unable to load official documents because backend configuration is missing.');
      setLoadingDocs(false);
      return;
    }
    let mounted = true;
    fetchPublicOfficialDocuments()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setDocsError('Unable to load official documents right now. Please try again shortly.');
          return;
        }
        if (Array.isArray(data)) {
          setDocsError('');
          setRemoteDocs(
            data.map((doc) => ({
              id: doc.id,
              title: doc.title,
              description: doc.description || '',
              category: doc.category || 'Notice',
              href: getWebsiteDocumentUrl(doc),
              filename: doc.file_name || doc.title,
              format: doc.format_label || (doc.file_url ? 'FILE' : 'NOTICE'),
              sizeLabel: formatFileSize(doc.size_bytes),
              isPinned: Boolean(doc.is_pinned),
              publishedAt: formatDocDate(doc.created_at),
              uploaderName: doc.uploader_name || '',
            })),
          );
        }
      })
      .catch(() => {
        if (mounted) {
          setDocsError('Unable to load official documents right now. Please try again shortly.');
        }
      })
      .finally(() => {
        if (mounted) setLoadingDocs(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const allItems = useMemo(() => [...remoteDocs, ...DOWNLOAD_ITEMS], [remoteDocs]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allItems.map((item) => item.category).filter(Boolean)));
    return ['All', ...unique];
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((item) => {
      const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
      const matchesQuery =
        !q ||
        item.title?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.format?.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [allItems, activeCategory, query]);

  const handleDownload = async (item) => {
    if (!item.href) return;
    setDownloadError('');
    try {
      const response = await fetch(item.href);
      const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
      const isHtmlFallback = contentType.includes('text/html') && !String(item.filename || '').toLowerCase().endsWith('.html');
      if (!response.ok || isHtmlFallback) {
        throw new Error(`HTTP ${response.status || 'ERROR'}`);
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = item.filename || 'document';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setDownloadedId(item.id);
      window.setTimeout(() => {
        setDownloadedId((current) => (current === item.id ? null : current));
      }, 2200);
    } catch {
      setDownloadError(`Could not download "${item.title || 'document'}". Please try again or open it directly.`);
    }
  };

  return (
    <div className="downloads-page-wrapper">
      <TitleJumbotron
        bigHeader="DOWNLOADS"
        bigHeaderCaps="CENTER"
        subtitle="OFFICIAL NOTICES, BROCHURES, RULEBOOKS & CIRCULARS • TECHNORITI '27"
      />

      <ThemedGravityStars count={160}>
        <Container className="py-5">
          {loadingDocs && allItems.length === 0 ? (
            <div className="downloads-empty-card text-center p-4 p-md-5 rounded-4 mx-auto" style={{ maxWidth: '720px' }}>
              <p className="text-white-50 mb-0">Loading official notices and downloadable documents...</p>
            </div>
          ) : docsError && allItems.length === 0 ? (
            <div role="alert" className="downloads-empty-card text-center p-4 p-md-5 rounded-4 mx-auto" style={{ maxWidth: '720px' }}>
              <h2 className="h4 fw-bold text-white mb-2">Unable to Load Official Documents</h2>
              <p className="text-white-50 mb-4 mx-auto" style={{ maxWidth: '540px' }}>
                {docsError}
              </p>
              <div className="d-flex justify-content-center gap-3 flex-wrap">
                <ButtonWithIcon to="/contact">Contact Official Desk</ButtonWithIcon>
              </div>
            </div>
          ) : allItems.length === 0 ? (
            <div className="downloads-empty-card text-center p-4 p-md-5 rounded-4 mx-auto" style={{ maxWidth: '720px' }}>
              <div className="downloads-empty-icon mx-auto mb-3">
                <FolderOpen size={28} aria-hidden="true" />
              </div>
              <span className="download-category-eyebrow d-block mb-2">OFFICIAL DOCUMENTS</span>
              <h2 className="display-6 fw-bold text-white mb-3">Downloads Coming Soon</h2>
              <p className="text-white-50 mb-4 mx-auto" style={{ maxWidth: '540px' }}>
                Official event brochures, competition rulebooks, and campus circulars for Technoriti '27
                will be published here shortly. Meanwhile, you can explore competition details on the Events page.
              </p>
              <div className="d-flex justify-content-center gap-3 flex-wrap">
                <ButtonWithIcon to="/events">Explore 26 Arenas</ButtonWithIcon>
                <ButtonWithIcon to="/contact">Contact Official Desk</ButtonWithIcon>
              </div>
            </div>
          ) : (
            <>
              {downloadError && (
                <div role="alert" className="alert alert-danger mb-4 small">
                  {downloadError}
                </div>
              )}
              <div className="downloads-toolbar-card p-4 rounded-4 mb-5">
                <Row className="gy-3 align-items-center">
                  <Col lg={7}>
                    <div className="d-flex flex-wrap gap-2" role="tablist" aria-label="Download categories">
                      {categories.map((category) => (
                        <button
                          key={category}
                          type="button"
                          role="tab"
                          aria-selected={activeCategory === category}
                          onClick={() => setActiveCategory(category)}
                          className={`downloads-filter-pill${activeCategory === category ? ' active' : ''}`}
                        >
                          {category}
                        </button>
                      ))}
                    </div>
                  </Col>
                  <Col lg={5}>
                    <div className="downloads-search-wrap">
                      <Search size={16} className="downloads-search-icon" aria-hidden="true" />
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search official documents..."
                        aria-label="Search downloadable resources"
                        className="downloads-search-input"
                      />
                    </div>
                  </Col>
                </Row>
              </div>

              {filteredItems.length === 0 ? (
                <div className="downloads-empty-card text-center p-5 rounded-4">
                  <h4 className="text-white mb-2">No matching files found</h4>
                  <p className="text-white-50 mb-3">
                    Try clearing your search filter or switching back to All categories.
                  </p>
                  <button
                    type="button"
                    className="downloads-action-btn"
                    onClick={() => {
                      setActiveCategory('All');
                      setQuery('');
                    }}
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <Row className="gy-4">
                  {filteredItems.map((item) => {
                    const isDone = downloadedId === item.id;
                    return (
                      <Col lg={4} md={6} key={item.id}>
                        <Card className="download-resource-card h-100 p-4 rounded-4">
                          <div className="d-flex justify-content-between align-items-start mb-3">
                            <div className="download-icon-box rounded-3">
                              {item.isPinned ? (
                                <Pin size={20} aria-hidden="true" />
                              ) : item.href ? (
                                <FileText size={22} aria-hidden="true" />
                              ) : (
                                <Bell size={20} aria-hidden="true" />
                              )}
                            </div>
                            <div className="d-flex align-items-center gap-2 flex-wrap justify-content-end">
                              {item.isPinned && <span className="download-format-badge">Pinned</span>}
                              {item.sizeLabel && <span className="download-meta-badge">{item.sizeLabel}</span>}
                              {item.format && <span className="download-format-badge">{item.format}</span>}
                            </div>
                          </div>

                          {(item.category || item.publishedAt) && (
                            <div className="download-category-eyebrow d-flex align-items-center justify-content-between gap-2">
                              <span>{item.category}</span>
                              {item.publishedAt && (
                                <span className="text-white-50 fw-normal" style={{ letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                                  {item.publishedAt}
                                </span>
                              )}
                            </div>
                          )}
                          <h4 className="text-white mb-2">{item.title}</h4>
                          <p className="text-white-50 small mb-4 flex-grow-1" style={{ whiteSpace: 'pre-line' }}>
                            {item.description || 'Official circular issued by the Technoriti organizing committee.'}
                          </p>

                          {item.href ? (
                            <div className="d-flex align-items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleDownload(item)}
                                className={`downloads-action-btn flex-grow-1${isDone ? ' downloaded' : ''}`}
                              >
                                {isDone ? (
                                  <>
                                    <Check size={16} aria-hidden="true" />
                                    <span>Downloaded</span>
                                  </>
                                ) : (
                                  <>
                                    <Download size={16} aria-hidden="true" />
                                    <span>Download{item.format ? ` ${item.format}` : ''}</span>
                                  </>
                                )}
                              </button>
                              <a
                                href={item.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${item.title} in new tab`}
                                className="downloads-secondary-btn"
                              >
                                <ExternalLink size={16} aria-hidden="true" />
                              </a>
                            </div>
                          ) : (
                            <div className="downloads-notice-footer small text-white-50 pt-2 border-top border-secondary">
                              Official Notice Board Announcement
                            </div>
                          )}
                        </Card>
                      </Col>
                    );
                  })}
                </Row>
              )}
            </>
          )}
        </Container>
      </ThemedGravityStars>
    </div>
  );
};

export default Downloads;
