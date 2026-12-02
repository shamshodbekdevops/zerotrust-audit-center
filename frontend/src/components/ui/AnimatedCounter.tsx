import { useEffect, useState } from 'react';

interface AnimatedCounterProps {
  value: number | null;
  suffix?: string;
  decimals?: number;
  placeholder?: string;
}

export function AnimatedCounter({
  value,
  suffix = '',
  decimals = 0,
  placeholder = '—',
}: AnimatedCounterProps) {
  const [display, setDisplay] = useState<number>(value ?? 0);

  useEffect(() => {
    if (value === null) return;
    const start = display;
    const end = value;
    if (start === end) return;
    const duration = 450;
    const startTime = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(start + (end - start) * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  if (value === null) return <span>{placeholder}</span>;
  const formatted = decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString();
  return (
    <span>
      {formatted}
      {suffix}
    </span>
  );
}
