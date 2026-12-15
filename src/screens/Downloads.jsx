import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Container, Row, Col, Card } from 'react-bootstrap';
import { Bell, BookOpen, Check, Download, ExternalLink, FileText, FolderOpen, Pin, Search, X } from 'lucide-react';
import TitleJumbotron from '../components/Title_Jumbotron';
import ButtonWithIcon from '../components/ui/ButtonWithIcon';
import GlassFolder from '../components/ui/glass-folder-cards';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import RulebookPdfModal from '../components/RulebookPdfModal';
import { useTheme } from '../context/ThemeContext';
import { hasRulebookChunk, loadRulebookBlobUrl } from '../lib/rulebookLoaders';
import { fetchWithTimeout } from '../lib/fetchWithTimeout';
import { fetchPublicOfficialDocuments, getWebsiteDocumentUrl, isSupabaseConfigured } from '../lib/supabaseClient';
import './Downloads.scss';

export const DOWNLOAD_ITEMS = [
  {
    id: 'rulebook-hackathon',
    title: 'The Limited-AI Hackathon — Rulebook',
    description: 'CSE · Coding & Cybersecurity · Stage rules, 20-prompt limit & judging rubric.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/CSE_Limited_AI_Hackathon.pdf',
    filename: 'CSE_Limited_AI_Hackathon.pdf',
    format: 'PDF',
    sizeLabel: '79.6 KB',
  },
  {
    id: 'rulebook-codechaos',
    title: 'Code Chaos — Rulebook',
    description: 'CSE · Coding & Cybersecurity · Relay coding, blind coding & bug hunt rules.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/CSE_Code_Chaos.pdf',
    filename: 'CSE_Code_Chaos.pdf',
    format: 'PDF',
    sizeLabel: '71.6 KB',
  },
  {
    id: 'rulebook-codingquiz',
    title: 'The Coding Quiz Challenge — Rulebook',
    description: 'CSE · Coding & Cybersecurity · Round timing, scoring & tie-breaker rules.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/CSE_Coding_Quiz_Challenge.pdf',
    filename: 'CSE_Coding_Quiz_Challenge.pdf',
    format: 'PDF',
    sizeLabel: '71.6 KB',
  },
  {
    id: 'rulebook-cyberctf',
    title: 'Cybersecurity Capture The Flag (CTF) — Rulebook',
    description: 'CSE · Coding & Cybersecurity · Jeopardy stages, flag format & scope policy.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/CSE_Cyber_Security_CTF.pdf',
    filename: 'CSE_Cyber_Security_CTF.pdf',
    format: 'PDF',
    sizeLabel: '72.0 KB',
  },
  {
    id: 'rulebook-openinnovation',
    title: 'The Open Innovation Challenge — Rulebook',
    description: 'Electrical · Robotics & Hardware · Pitch, PoC demo & jury evaluation rubric.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/EE_Open_Innovation_Challenge.pdf',
    filename: 'EE_Open_Innovation_Challenge.pdf',
    format: 'PDF',
    sizeLabel: '10.6 KB',
  },
  {
    id: 'rulebook-mazesolver',
    title: 'The Maze Solver — Rulebook',
    description: 'Electrical · Robotics & Hardware · Autonomous bot dimensions, maze layout & scoring.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/EE_Maze_Solver.pdf',
    filename: 'EE_Maze_Solver.pdf',
    format: 'PDF',
    sizeLabel: '9.0 KB',
  },
  {
    id: 'rulebook-hurdlemania',
    title: 'Hurdle-Mania: A Robotics Challenge — Rulebook',
    description: 'Electrical · Robotics & Hardware · Rover specs, track obstacles & safety rules.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/EE_Hurdlemania.pdf',
    filename: 'EE_Hurdlemania.pdf',
    format: 'PDF',
    sizeLabel: '8.7 KB',
  },
  {
    id: 'rulebook-linefollower',
    title: 'Line Follower Robo-Race — Rulebook',
    description: 'ECE · Robotics & Hardware · Track dimensions, checkpoints & autonomous rules.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/ECE_Line_Follower_RoboRace.pdf',
    filename: 'ECE_Line_Follower_RoboRace.pdf',
    format: 'PDF',
    sizeLabel: '233.1 KB',
  },
  {
    id: 'rulebook-circuitinnovators',
    title: 'Circuit Innovators Challenge — Rulebook',
    description: 'ECE · Robotics & Hardware · Supplied kit, rounds & 100-mark evaluation rubric.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/ECE_Circuit_Innovators_Challenge.pdf',
    filename: 'ECE_Circuit_Innovators_Challenge.pdf',
    format: 'PDF',
    sizeLabel: '241.2 KB',
  },
  {
    id: 'rulebook-matlab',
    title: 'MATLAB Challenge — Rulebook',
    description: 'ECE · Robotics & Hardware · Four elimination stages, timing & grading breakdown.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/ECE_MATLAB_Challenge.pdf',
    filename: 'ECE_MATLAB_Challenge.pdf',
    format: 'PDF',
    sizeLabel: '203.6 KB',
  },
  {
    id: 'rulebook-robosoccer',
    title: 'RoboSoccer (Robotics Football) — Rulebook',
    description: 'Mechanical · Robotics & Hardware · Turf arena, bot limits & match timing.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Mechanical_RoboSoccer.pdf',
    filename: 'Mechanical_RoboSoccer.pdf',
    format: 'PDF',
    sizeLabel: '88.0 KB',
  },
  {
    id: 'rulebook-robosumo',
    title: 'Robo Sumo Tournament — Rulebook',
    description: 'Mechanical · Robotics & Hardware · Weight & box limits, Dohyo rules & banned gear.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Mechanical_Robo_Sumo.pdf',
    filename: 'Mechanical_Robo_Sumo.pdf',
    format: 'PDF',
    sizeLabel: '80.9 KB',
  },
  {
    id: 'rulebook-robowar',
    title: 'Robo-War — Rulebook',
    description: 'ECE · Robotics & Hardware · 8 kg class specs, bout rules & safety scrutineering.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/ECE_Robo_War.pdf',
    filename: 'ECE_Robo_War.pdf',
    format: 'PDF',
    sizeLabel: '237.6 KB',
  },
  {
    id: 'rulebook-bridgeit',
    title: 'BRIDGE IT: Load Bearing Challenge — Rulebook',
    description: 'Civil · Design, Civil & Mechanical · Span, kit limits & structural efficiency scoring.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Civil_Bridge_It.pdf',
    filename: 'Civil_Bridge_It.pdf',
    format: 'PDF',
    sizeLabel: '52.3 KB',
  },
  {
    id: 'rulebook-buildit',
    title: 'BUILD IT: Tower Challenge — Rulebook',
    description: 'Civil · Design, Civil & Mechanical · Height rules, top load & stability test.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Civil_Build_It.pdf',
    filename: 'Civil_Build_It.pdf',
    format: 'PDF',
    sizeLabel: '52.1 KB',
  },
  {
    id: 'rulebook-seismicsurvivor',
    title: 'SEISMIC SURVIVOR — Rulebook',
    description: 'Civil · Design, Civil & Mechanical · Multi-storey build specs & shake-table levels.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Civil_Seismic_Survivor.pdf',
    filename: 'Civil_Seismic_Survivor.pdf',
    format: 'PDF',
    sizeLabel: '52.2 KB',
  },
  {
    id: 'rulebook-rcthrust',
    title: 'RC Thrust Challenge — Rulebook',
    description: 'Mechanical · Design, Civil & Mechanical · Propulsion rig limits, failsafe & trials.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Mechanical_RC_Thrust_Challenge.pdf',
    filename: 'Mechanical_RC_Thrust_Challenge.pdf',
    format: 'PDF',
    sizeLabel: '101.5 KB',
  },
  {
    id: 'rulebook-solidworks',
    title: 'SolidWorks Design Challenge — Rulebook',
    description: 'Mechanical · Design, Civil & Mechanical · 3 timed CAD rounds & workstation rules.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Mechanical_SolidWorks_Design_Challenge.pdf',
    filename: 'Mechanical_SolidWorks_Design_Challenge.pdf',
    format: 'PDF',
    sizeLabel: '95.6 KB',
  },
  {
    id: 'rulebook-quiz',
    title: 'Quiz Competition — Rulebook',
    description: 'ECE · Cultural & Literary Arena · Written screening & KBC-style stage rounds.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/ECE_Quiz_Competition.pdf',
    filename: 'ECE_Quiz_Competition.pdf',
    format: 'PDF',
    sizeLabel: '205.9 KB',
  },
  {
    id: 'rulebook-paintball',
    title: 'PaintBall and Fun Event — Rulebook',
    description: 'ECE · Cultural & Literary Arena · Skirmish safety, Patintero & Dodge-It formats.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/ECE_PaintBall_and_Fun_Event.pdf',
    filename: 'ECE_PaintBall_and_Fun_Event.pdf',
    format: 'PDF',
    sizeLabel: '200.2 KB',
  },
  {
    id: 'rulebook-nukkad',
    title: 'Nukkad Natak — Rulebook',
    description: 'Cultural · Cultural & Literary Arena · Team size, attire & unamplified stage rules.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Cultural_Nukkad_Natak.pdf',
    filename: 'Cultural_Nukkad_Natak.pdf',
    format: 'PDF',
    sizeLabel: '55.6 KB',
  },
  {
    id: 'rulebook-singing',
    title: 'Singing (Solo / Group) — Rulebook',
    description: 'Cultural · Cultural & Literary Arena · Slot timing, karaoke track & judging rubric.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Cultural_Singing.pdf',
    filename: 'Cultural_Singing.pdf',
    format: 'PDF',
    sizeLabel: '55.4 KB',
  },
  {
    id: 'rulebook-dancing',
    title: 'Dance (Solo / Group) — Rulebook',
    description: 'Cultural · Cultural & Literary Arena · Choreography duration, audio submission & rubric.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Cultural_Dance.pdf',
    filename: 'Cultural_Dance.pdf',
    format: 'PDF',
    sizeLabel: '55.5 KB',
  },
  {
    id: 'rulebook-esports',
    title: 'E-Sports (FreeFire, BGMI & Chess.com) — Rulebook',
    description: 'Mechanical · Esports & Gaming · Combined official rulebook for all 3 gaming titles.',
    category: 'Event Rulebook',
    href: '/rulebooks/events/Mechanical_E_Sports.pdf',
    filename: 'Mechanical_E_Sports.pdf',
    format: 'PDF',
    sizeLabel: '80.0 KB',
  },
];

const byId = Object.fromEntries(DOWNLOAD_ITEMS.map((item) => [item.id, item]));

const toFolderFile = (item, artPreset) => ({
  name: item.title.replace(/\s*—\s*Rulebook$/i, ''),
  meta: [item.format, item.sizeLabel].filter(Boolean).join(' · ') || item.category || 'Official',
  href: item.href || undefined,
  ...(artPreset ? { art: artPreset } : {}),
});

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

const getFolderWidth = () => {
  if (typeof window === 'undefined') return 308;
  if (window.innerWidth < 400) return 276;
  if (window.innerWidth < 768) return 296;
  return 312;
};

const Downloads = () => {
  const { isLight } = useTheme();
  const [activeCategory, setActiveCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [downloadedId, setDownloadedId] = useState(null);
  const [activeRulebook, setActiveRulebook] = useState(null);
  const [remoteDocs, setRemoteDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(Boolean(isSupabaseConfigured));
  const [docsError, setDocsError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [failedDownloadItem, setFailedDownloadItem] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [folderWidth, setFolderWidth] = useState(getFolderWidth);
  const indexRef = useRef(null);
  const docsSeqRef = useRef(0);
  const timersRef = useRef([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const activeTimers = timersRef.current;
    return () => {
      mountedRef.current = false;
      activeTimers.forEach((id) => window.clearTimeout(id));
      activeTimers.length = 0;
    };
  }, []);

  useEffect(() => {
    const onResize = () => setFolderWidth(getFolderWidth());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const loadRemoteDocs = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setDocsError('');
      setLoadingDocs(false);
      return;
    }
    const seq = ++docsSeqRef.current;
    setLoadingDocs(true);
    setDocsError('');
    try {
      const { data, error } = await fetchPublicOfficialDocuments();
      if (!mountedRef.current || seq !== docsSeqRef.current) return;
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
    } catch {
      if (mountedRef.current && seq === docsSeqRef.current) {
        setDocsError('Unable to load official documents right now. Please try again shortly.');
      }
    } finally {
      if (mountedRef.current && seq === docsSeqRef.current) {
        setLoadingDocs(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadRemoteDocs();
  }, [loadRemoteDocs]);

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

  const openItemPreview = (item) => {
    if (!item?.href) return;
    if (hasRulebookChunk(item.href)) {
      setActiveRulebook({
        id: item.id,
        title: item.title,
        rulebook_pdf: item.href,
        rulebook_page: 1,
        rulebook_section: item.category || 'Official Document',
      });
      return;
    }
    window.open(item.href, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = async (item) => {
    if (!item?.href || downloadingId) return;
    setDownloadingId(item.id || 'active');
    setDownloadError('');
    setFailedDownloadItem(null);
    const boundFetch =
      typeof window !== 'undefined' && typeof window.fetch === 'function'
        ? window.fetch.bind(window)
        : fetch;
    try {
      let objectUrl = '';
      if (hasRulebookChunk(item.href)) {
        objectUrl = await loadRulebookBlobUrl(item.href);
      } else {
        const response = await fetchWithTimeout(boundFetch, item.href, {}, 20000);
        const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
        const isHtmlFallback =
          contentType.includes('text/html') && !String(item.filename || '').toLowerCase().endsWith('.html');
        if (!response.ok || isHtmlFallback) {
          throw new Error(`HTTP ${response.status || 'ERROR'}`);
        }
        const blob = await response.blob();
        objectUrl = URL.createObjectURL(blob);
      }
      if (!mountedRef.current) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = item.filename || 'document';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      const revokeTimer = window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      timersRef.current.push(revokeTimer);
      setDownloadedId(item.id);
      const doneTimer = window.setTimeout(() => {
        if (!mountedRef.current) return;
        setDownloadedId((current) => (current === item.id ? null : current));
      }, 2200);
      timersRef.current.push(doneTimer);
    } catch (err) {
      if (!mountedRef.current) return;
      setFailedDownloadItem(item);
      setDownloadError(
        err?.code === 'TIMEOUT'
          ? `Download timed out for "${item.title || 'document'}". Please retry or open it directly.`
          : `Could not download "${item.title || 'document'}". Please try again or open it directly.`,
      );
    } finally {
      if (mountedRef.current) {
        setDownloadingId(null);
      }
    }
  };

  const jumpToFilter = (nextCategory, nextQuery = '') => {
    setActiveCategory(nextCategory);
    setQuery(nextQuery);
    indexRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const handleFolderFileSelect = (folderItems, file) => {
    const matched = folderItems.find((item) => item?.href === file.href || item?.title?.startsWith(file.name));
    if (matched?.id === 'notice-error') {
      void loadRemoteDocs();
      return;
    }
    if (matched) openItemPreview(matched);
  };

  const folderArchives = useMemo(() => {
    const noticeItems = remoteDocs.length
      ? remoteDocs
      : [
          {
            id: docsError && !loadingDocs ? 'notice-error' : 'notice-placeholder',
            title: loadingDocs
              ? 'Syncing official circulars…'
              : docsError
                ? 'Notices unavailable — tap to retry'
                : 'Official Desk Circulars',
            category: 'Notice',
            format: docsError && !loadingDocs ? 'RETRY' : 'DESK',
            sizeLabel: loadingDocs ? 'Live' : docsError ? 'Error' : 'BCE',
          },
        ];

    const cseItems = [
      byId['rulebook-hackathon'],
      byId['rulebook-codechaos'],
      byId['rulebook-codingquiz'],
      byId['rulebook-cyberctf'],
    ].filter(Boolean);

    const eeItems = [
      byId['rulebook-openinnovation'],
      byId['rulebook-mazesolver'],
      byId['rulebook-hurdlemania'],
    ].filter(Boolean);

    const eceItems = [
      byId['rulebook-circuitinnovators'],
      byId['rulebook-linefollower'],
      byId['rulebook-robowar'],
      byId['rulebook-matlab'],
      byId['rulebook-quiz'],
      byId['rulebook-paintball'],
    ].filter(Boolean);

    const civilMechItems = [
      byId['rulebook-bridgeit'],
      byId['rulebook-buildit'],
      byId['rulebook-seismicsurvivor'],
      byId['rulebook-robosoccer'],
      byId['rulebook-robosumo'],
      byId['rulebook-rcthrust'],
      byId['rulebook-solidworks'],
    ].filter(Boolean);

    const culturalGamingItems = [
      byId['rulebook-nukkad'],
      byId['rulebook-singing'],
      byId['rulebook-dancing'],
      byId['rulebook-esports'],
    ].filter(Boolean);

    return [
      {
        key: `notices-${remoteDocs.map((d) => d.id).join(',')}`,
        label: 'Official Notices',
        meta: remoteDocs.length ? `${remoteDocs.length} circular${remoteDocs.length === 1 ? '' : 's'}` : 'Campus Desk',
        art: 'glacier',
        seed: 2,
        labelPlacement: 'top-left',
        items: noticeItems,
        filterCategory: remoteDocs.some((d) => d.category === 'Notice') ? 'Notice' : 'All',
        filterQuery: '',
        appearDelay: 0,
      },
      {
        key: 'cse',
        label: 'Coding & CTF',
        meta: `${cseItems.length} PDFs · CSE`,
        art: 'aurora',
        seed: 3,
        labelPlacement: 'bottom-left',
        items: cseItems,
        sheetArts: { 0: 'aurora', 3: 'ember' },
        filterCategory: 'Event Rulebook',
        filterQuery: 'CSE',
        appearDelay: 70,
      },
      {
        key: 'ee',
        label: 'Autonomous Bots',
        meta: `${eeItems.length} PDFs · EE`,
        art: 'verdant',
        seed: 6,
        labelPlacement: 'top-left',
        items: eeItems,
        sheetArts: { 0: 'verdant' },
        filterCategory: 'Event Rulebook',
        filterQuery: 'Electrical',
        appearDelay: 140,
      },
      {
        key: 'ece',
        label: 'Hardware & Quiz',
        meta: `${eceItems.length} PDFs · ECE`,
        art: 'dusk',
        seed: 8,
        labelPlacement: 'bottom-left',
        items: eceItems,
        sheetArts: { 2: 'dusk', 5: 'ember' },
        filterCategory: 'Event Rulebook',
        filterQuery: 'ECE',
        appearDelay: 210,
      },
      {
        key: 'civil-mech',
        label: 'Civil & Mechanical',
        meta: `${civilMechItems.length} PDFs · CE + ME`,
        art: 'ember',
        seed: 11,
        labelPlacement: 'top-right',
        items: civilMechItems,
        sheetArts: { 3: 'ember', 6: 'aurora' },
        filterCategory: 'Event Rulebook',
        filterQuery: 'Mechanical',
        appearDelay: 280,
      },
      {
        key: 'cultural-gaming',
        label: 'Cultural & E-Sports',
        meta: `${culturalGamingItems.length} PDFs · Stage`,
        art: 'aurora',
        seed: 15,
        labelPlacement: 'bottom-left',
        items: culturalGamingItems,
        sheetArts: { 1: 'dusk', 3: 'ember' },
        filterCategory: 'Event Rulebook',
        filterQuery: 'Cultural',
        appearDelay: 350,
      },
    ];
  }, [remoteDocs, loadingDocs, docsError]);

  const folderTone = isLight ? 'light' : 'dark';

  return (
    <div className="downloads-page-wrapper">
      <TitleJumbotron
        bigHeader="DOWNLOADS"
        bigHeaderCaps="CENTER"
        subtitle="OFFICIAL NOTICES, BROCHURES, RULEBOOKS & CIRCULARS • TECHNORITI '27"
      />

      <ThemedGravityStars count={140}>
        <Container className="py-4 py-md-5">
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
                <button
                  type="button"
                  className="downloads-action-btn"
                  disabled={loadingDocs}
                  onClick={() => void loadRemoteDocs()}
                >
                  Retry
                </button>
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
              {docsError && (
                <div role="alert" className="alert alert-warning mb-4 small d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <span>{docsError}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-dark rounded-pill px-3"
                    disabled={loadingDocs}
                    onClick={() => void loadRemoteDocs()}
                  >
                    Retry
                  </button>
                </div>
              )}
              {downloadError && (
                <div role="alert" className="alert alert-danger mb-4 small d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <span>{downloadError}</span>
                  {failedDownloadItem && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light rounded-pill px-3"
                      disabled={Boolean(downloadingId)}
                      onClick={() => void handleDownload(failedDownloadItem)}
                    >
                      {downloadingId ? 'Retrying...' : 'Retry'}
                    </button>
                  )}
                </div>
              )}

              <section className="downloads-vault-section rounded-4 p-3 p-md-5 mb-5" aria-labelledby="downloads-vault-heading">
                <div className="downloads-vault-dots" aria-hidden="true" />
                <div className="downloads-vault-header d-flex flex-column flex-md-row align-items-md-end justify-content-between gap-2 mb-4">
                  <div>
                    <h2 id="downloads-vault-heading" className="downloads-vault-title mb-1">
                      Rulebook &amp; Circular Vault
                    </h2>
                    <p className="downloads-vault-subtitle mb-0">
                      Click any frosted folder to fan its files, then choose a sheet to open the instant reader.
                    </p>
                  </div>
                  <div className="downloads-vault-hint">
                    <span>Tap folder to fan · Tap sheet to read</span>
                  </div>
                </div>

                <div className="downloads-vault-grid">
                  {folderArchives.map((folder) => {
                    const folderFiles = folder.items.map((item, idx) =>
                      toFolderFile(item, folder.sheetArts?.[idx]),
                    );
                    const firstActionable = folder.items.find((it) => Boolean(it?.href));
                    return (
                      <div key={folder.key} className="downloads-vault-cell">
                        <GlassFolder
                          label={folder.label}
                          meta={folder.meta}
                          tone={folderTone}
                          art={folder.art}
                          seed={folder.seed}
                          labelPlacement={folder.labelPlacement}
                          width={folderWidth}
                          action="more"
                          appear
                          appearDelay={folder.appearDelay}
                          files={folderFiles}
                          onFileSelect={(file) => handleFolderFileSelect(folder.items, file)}
                          menu={[
                            ...(firstActionable
                              ? [
                                  {
                                    label: `Read ${firstActionable.title.replace(/\s*—\s*Rulebook$/i, '')}`,
                                    onSelect: () => openItemPreview(firstActionable),
                                  },
                                ]
                              : []),
                            {
                              label: `Filter ${folder.label} below`,
                              onSelect: () => jumpToFilter(folder.filterCategory, folder.filterQuery),
                            },
                          ]}
                        />
                      </div>
                    );
                  })}
                </div>
              </section>

              <section id="downloads-index" ref={indexRef} aria-label="Complete Document Directory">
                <div className="downloads-toolbar-card p-3 p-md-4 rounded-4 mb-4 mb-md-5">
                  <Row className="gy-3 align-items-center">
                    <Col lg={7}>
                      <div className="d-flex flex-wrap align-items-center gap-2" role="tablist" aria-label="Download categories">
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
                        <span className="downloads-count-pill ms-auto ms-lg-2">
                          {filteredItems.length} {filteredItems.length === 1 ? 'file' : 'files'}
                        </span>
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
                        {(query || activeCategory !== 'All') && (
                          <button
                            type="button"
                            aria-label="Clear search and filters"
                            className="downloads-clear-btn"
                            onClick={() => {
                              setActiveCategory('All');
                              setQuery('');
                            }}
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        )}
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
                  <Row className="gy-3 gy-md-4">
                    {filteredItems.map((item) => {
                      const isDone = downloadedId === item.id;
                      const isBundledRulebook = Boolean(item.href && hasRulebookChunk(item.href));
                      return (
                        <Col lg={4} md={6} key={item.id}>
                          <Card className="download-resource-card h-100 p-3 p-sm-4 rounded-4">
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
                                  disabled={downloadingId === item.id}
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
                                  aria-label={
                                    isBundledRulebook
                                      ? `Read ${item.title} in browser`
                                      : `Open ${item.title} in new tab`
                                  }
                                  title={isBundledRulebook ? 'Read in browser' : 'Open in new tab'}
                                  className="downloads-secondary-btn"
                                  onClick={(e) => {
                                    if (
                                      isBundledRulebook &&
                                      !e.metaKey &&
                                      !e.ctrlKey &&
                                      !e.shiftKey &&
                                      !e.altKey &&
                                      e.button === 0
                                    ) {
                                      e.preventDefault();
                                      openItemPreview(item);
                                    }
                                  }}
                                >
                                  {isBundledRulebook ? (
                                    <BookOpen size={16} aria-hidden="true" />
                                  ) : (
                                    <ExternalLink size={16} aria-hidden="true" />
                                  )}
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
              </section>
            </>
          )}
        </Container>
      </ThemedGravityStars>
      <RulebookPdfModal
        competition={activeRulebook}
        onOpenChange={(open) => {
          if (!open) setActiveRulebook(null);
        }}
      />
    </div>
  );
};

export default Downloads;
