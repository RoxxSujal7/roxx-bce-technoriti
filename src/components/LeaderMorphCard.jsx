import React, { useMemo } from 'react';
import ReadingMorphCard from './ui/reading-morph-card';

const FOCAL_POSITIONS = {
  'patron-bimlesh': '50% 18%',
  'copatron-shashank': '50% 20%',
  'copatron-pushpalata': '50% 22%',
  'convenor-abhinav': '50% 20%',
};

function extractNoticeNumber(attribution) {
  const match = String(attribution || '').match(/Notice\s+No\.?\s*([A-Za-z0-9-]+)/i);
  return match ? `No. ${match[1]}` : '';
}

function getConciseRole(roleTitle, designation) {
  if (/co-convenor/i.test(designation || '')) return 'Co-Convenor';
  if (/convenor/i.test(designation || '') || /convenor/i.test(roleTitle || '')) return 'Convenor';
  if (/co-patron/i.test(roleTitle || '')) return 'Co-Patron';
  if (/patron/i.test(roleTitle || '')) return 'Patron';
  if (/developer/i.test(roleTitle || '')) return 'Developer';
  return roleTitle || 'Leadership';
}

const LeaderMorphCard = ({
  member,
  roleTitle = 'Leadership',
  noticeAttribution = '',
  open,
  onOpenChange,
  loading = 'lazy',
  objectPosition,
  actionLabel,
  onAction,
  className = '',
}) => {
  const name = member?.name || '';
  const designation = member?.designation || '';
  const caption = member?.caption || '';

  const scenes = useMemo(() => {
    const raw =
      Array.isArray(member?.photos) && member.photos.length > 0
        ? member.photos
        : member?.img
          ? [member.img]
          : [];
    return raw.map((src) => ({ src, alt: name || 'Leadership member' }));
  }, [member?.img, member?.photos, name]);

  const stats = useMemo(() => {
    const noticeNo = extractNoticeNumber(noticeAttribution);
    const items = [
      { value: getConciseRole(roleTitle, designation), label: 'Role' },
      { value: 'BCE Bhagalpur', label: 'Institution' },
      { value: "Technoriti '27", label: 'Edition' },
    ];
    if (noticeNo) {
      items.push({ value: noticeNo, label: 'Official Notice', restOnly: true });
    }
    return items;
  }, [designation, noticeAttribution, roleTitle]);

  const resolvedPosition =
    objectPosition || member?.photoPosition || FOCAL_POSITIONS[member?.id] || '50% 22%';

  return (
    <ReadingMorphCard
      title={name}
      author={designation}
      synopsis={caption}
      stats={stats}
      scenes={scenes}
      resumeLabel={actionLabel}
      onResume={onAction}
      open={open}
      onOpenChange={onOpenChange}
      width="min(340px, 100%)"
      height="400px"
      fontHref={null}
      objectPosition={resolvedPosition}
      loading={loading}
      className={className}
    />
  );
};

export default LeaderMorphCard;
