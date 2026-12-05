import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MapView } from '@/components/MapView';
import { loadGoogleMaps, mapsScriptUrl } from '@/components/google-maps';

afterEach(() => {
  document.querySelectorAll('script[data-google-maps]').forEach((s) => s.remove());
  delete (window as { google?: unknown }).google;
});

describe('the dashboard map (Google Maps, owner 2026-12-04)', () => {
  it('asks Google for the Arabic map of Egypt with the key', () => {
    const url = new URL(mapsScriptUrl('KEY-1', 'cb'));
    expect(url.origin + url.pathname).toBe('https://maps.googleapis.com/maps/api/js');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ key: 'KEY-1', language: 'ar', region: 'EG', loading: 'async', callback: 'cb' });
  });

  it('adds the script once however many maps ask, and resolves when Google calls back', async () => {
    const first = loadGoogleMaps('KEY-1');
    const second = loadGoogleMaps('KEY-1');
    const scripts = document.querySelectorAll('script[data-google-maps]');
    expect(scripts).toHaveLength(1);
    const callback = new URL((scripts[0] as HTMLScriptElement).src).searchParams.get('callback') as string;
    const maps = { Map: function Map() {} };
    (window as { google?: unknown }).google = { maps };
    (window as unknown as Record<string, () => void>)[callback]();
    await expect(first).resolves.toBe(maps);
    await expect(second).resolves.toBe(maps);
  });

  it('says so when the dashboard was built without a key, instead of a blank box', () => {
    render(<MapView label="موقع المتجر" pin={null} onPin={() => {}} apiKey="" />);
    expect(screen.getByRole('application', { name: 'موقع المتجر' })).toHaveTextContent('الخريطة غير متاحة: مفتاح خرائط جوجل غير مضبوط');
  });
});
