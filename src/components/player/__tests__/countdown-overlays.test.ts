// @vitest-environment jsdom
import React, { act, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ResumePrompt from '@/components/player/ResumePrompt';
import NextEpisodeOverlay from '@/components/player/NextEpisodeOverlay';

// Bật cờ môi trường act() cho React 19 trong JSDOM
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Component cha giả lập VideoPlayer gọi setResumeSeconds(0) khi ResumePrompt tự động kích hoạt onResume
 */
function ParentWithResumePrompt({ onResumed }: { onResumed: () => void }) {
  const [resumeSeconds, setResumeSeconds] = useState(45);

  if (resumeSeconds <= 0) return null;

  return React.createElement(ResumePrompt, {
    savedSeconds: resumeSeconds,
    onResume: () => {
      setResumeSeconds(0);
      onResumed();
    },
    onRestart: () => setResumeSeconds(0),
    onDismiss: () => setResumeSeconds(0),
  });
}

/**
 * Component cha giả lập VideoPlayer gọi setShowNextOverlay(false) khi NextEpisodeOverlay đếm ngược về 0
 */
function ParentWithNextOverlay({ onPlayedNext }: { onPlayedNext: () => void }) {
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  return React.createElement(NextEpisodeOverlay, {
    nextEpisodeName: 'Tập 2',
    initialSeconds: 3,
    onPlayNext: () => {
      setVisible(false);
      onPlayedNext();
    },
    onCancel: () => setVisible(false),
  });
}

describe('ResumePrompt & NextEpisodeOverlay — không gọi setState của component cha trong pha render', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.useRealTimers();
    container.remove();
    vi.restoreAllMocks();
  });

  it('tự động tiếp tục xem sau 5 giây mà không phát sinh lỗi setState-in-render', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onResumed = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(StrictMode, null, React.createElement(ParentWithResumePrompt, { onResumed })),
      );
    });

    for (let i = 0; i < 5; i += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }

    expect(onResumed).toHaveBeenCalledTimes(1);
    const hasRenderSetStateError = errorSpy.mock.calls.some((args) =>
      args.some(
        (arg) =>
          typeof arg === 'string' && arg.includes('Cannot update a component'),
      ),
    );
    expect(hasRenderSetStateError).toBe(false);

    act(() => {
      root.unmount();
    });
  });

  it('tự động chuyển tập tiếp theo khi đếm ngược về 0 mà không phát sinh lỗi setState-in-render', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onPlayedNext = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(StrictMode, null, React.createElement(ParentWithNextOverlay, { onPlayedNext })),
      );
    });

    for (let i = 0; i < 3; i += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }

    expect(onPlayedNext).toHaveBeenCalledTimes(1);
    const hasRenderSetStateError = errorSpy.mock.calls.some((args) =>
      args.some(
        (arg) =>
          typeof arg === 'string' && arg.includes('Cannot update a component'),
      ),
    );
    expect(hasRenderSetStateError).toBe(false);

    act(() => {
      root.unmount();
    });
  });
});

