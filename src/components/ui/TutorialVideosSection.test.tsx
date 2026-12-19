import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TutorialVideosSection, {
  TUTORIAL_VIDEOS,
  getSafeYouTubeEmbedUrl,
  getSafeYouTubeWatchUrl,
} from './TutorialVideosSection';

describe('TutorialVideosSection', () => {
  test('validates YouTube IDs and builds privacy-enhanced embed URLs', () => {
    expect(getSafeYouTubeEmbedUrl('k1IXiiI5tW4')).toBe(
      'https://www.youtube-nocookie.com/embed/k1IXiiI5tW4?rel=0&autoplay=1&modestbranding=1',
    );
    expect(getSafeYouTubeWatchUrl('fMKdt42tIbU')).toBe('https://youtu.be/fMKdt42tIbU');
    expect(getSafeYouTubeEmbedUrl('bad?id=12345')).toBeNull();
    expect(getSafeYouTubeEmbedUrl('../evil')).toBeNull();
  });

  test('renders all 3 tutorial cards with no iframe mounted until clicked', () => {
    render(<TutorialVideosSection />);
    expect(screen.getByRole('heading', { name: 'Tutorials' })).toBeTruthy();
    TUTORIAL_VIDEOS.forEach((v) => {
      expect(screen.getByText(v.title)).toBeTruthy();
      expect(screen.queryByTitle(v.title)).toBeNull();
    });
  });

  test('opens accessible popover dialog with YouTube nocookie iframe and closes on Escape', async () => {
    render(<TutorialVideosSection />);
    fireEvent.click(screen.getByRole('button', { name: /Watch How to Register/i }));

    expect(screen.getByRole('dialog')).toBeTruthy();

    const iframe = screen.getByTitle('How to Register (4-Step Team Leader Guide)');
    expect(iframe.getAttribute('src')).toBe(
      'https://www.youtube-nocookie.com/embed/fMKdt42tIbU?rel=0&autoplay=1&modestbranding=1',
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
