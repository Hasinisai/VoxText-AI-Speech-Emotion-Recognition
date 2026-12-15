import React, { useEffect, useRef } from 'react';

interface AudioVisualizerProps {
  analyserNode: AnalyserNode | null;
  isRecording: boolean;
  isPaused: boolean;
  className?: string;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  analyserNode,
  isRecording,
  isPaused,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyserNode ? analyserNode.frequencyBinCount : 64;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      animationFrameRef.current = requestAnimationFrame(draw);

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      if (!isRecording || isPaused || !analyserNode) {
        // Draw resting gentle waveform
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const sliceWidth = width / 40;
        let x = 0;
        for (let i = 0; i < 40; i++) {
          const y = height / 2 + Math.sin(i * 0.3 + Date.now() * 0.002) * (isRecording ? 4 : 2);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceWidth;
        }
        ctx.stroke();
        return;
      }

      analyserNode.getByteFrequencyData(dataArray);

      // Draw frequency bars
      const barCount = 36;
      const barWidth = (width / barCount) - 3;
      let x = 2;

      for (let i = 0; i < barCount; i++) {
        // Sample frequency range
        const dataIndex = Math.floor((i / barCount) * (bufferLength / 2));
        const value = dataArray[dataIndex] || 0;
        const percent = value / 255;
        const barHeight = Math.max(4, percent * height * 0.85);
        const y = (height - barHeight) / 2;

        // Gradient styling
        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        gradient.addColorStop(0, '#3B82F6');
        gradient.addColorStop(1, '#2563EB');

        ctx.fillStyle = gradient;
        // Rounded bar — roundRect not available in all browsers, use fillRect as fallback
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barWidth, barHeight, 4);
        } else {
          ctx.rect(x, y, barWidth, barHeight);
        }
        ctx.fill();

        x += barWidth + 3;
      }
    };

    draw();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [analyserNode, isRecording, isPaused]);

  return (
    <canvas
      ref={canvasRef}
      width={400}
      height={80}
      className={`w-full h-20 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 ${className}`}
    />
  );
};
