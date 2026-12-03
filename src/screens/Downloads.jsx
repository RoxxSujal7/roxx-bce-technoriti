import React, { useMemo, useState } from 'react';
import { Container, Row, Col, Card } from 'react-bootstrap';
import { Check, Download, FileText, FolderOpen, Search } from 'lucide-react';
import TitleJumbotron from '../components/Title_Jumbotron';
import ButtonWithIcon from '../components/ui/ButtonWithIcon';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import './Downloads.scss';

// Add real published files (e.g. from /downloads/...) here when available.
export const DOWNLOAD_ITEMS = [];

const Downloads = () => {
  const [activeCategory, setActiveCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [downloadedId, setDownloadedId] = useState(null);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(DOWNLOAD_ITEMS.map((item) => item.category).filter(Boolean)));
    return ['All', ...unique];
  }, []);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DOWNLOAD_ITEMS.filter((item) => {
      const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
      const matchesQuery =
        !q ||
        item.title?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.format?.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [activeCategory, query]);

  const handleDownload = (item) => {
    const link = document.createElement('a');
    link.href = item.href;
    link.download = item.filename || '';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setDownloadedId(item.id);
    window.setTimeout(() => {
      setDownloadedId((current) => (current === item.id ? null : current));
    }, 2200);
  };

  return (
    <div className="downloads-page-wrapper">
      <TitleJumbotron
        bigHeader="DOWNLOADS"
        bigHeaderCaps="CENTER"
        subtitle="OFFICIAL BROCHURES, RULEBOOKS & CIRCULARS • TECHNORITI '27"
      />

      <ThemedGravityStars count={160}>
        <Container className="py-5">
          {DOWNLOAD_ITEMS.length === 0 ? (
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
                <ButtonWithIcon to="/events">Explore 29 Arenas</ButtonWithIcon>
                <ButtonWithIcon to="/contact">Contact Official Desk</ButtonWithIcon>
              </div>
            </div>
          ) : (
            <>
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
                              <FileText size={22} aria-hidden="true" />
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              {item.sizeLabel && <span className="download-meta-badge">{item.sizeLabel}</span>}
                              {item.format && <span className="download-format-badge">{item.format}</span>}
                            </div>
                          </div>

                          {item.category && <div className="download-category-eyebrow">{item.category}</div>}
                          <h4 className="text-white mb-2">{item.title}</h4>
                          <p className="text-white-50 small mb-4 flex-grow-1">{item.description}</p>

                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            className={`downloads-action-btn w-100${isDone ? ' downloaded' : ''}`}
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
