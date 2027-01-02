import { motion } from 'motion/react';
import { BOT_COLORS } from '../../../shared/constants.ts';

const SHAPE_MAP = [0, 1, 2, 3, 1, 3, 2, 4, 0, 3, 0, 4] as const;

function BotBody({ shape }: { shape: number }) {
  switch (shape) {
    case 0:
      return <circle cx="20" cy="20" r="19.1" />;
    case 1:
      return <path d="M20 0C23 3 37 15 37 24a17 17 0 1 1-34 0C3 15 17 3 20 0Z" />;
    case 2:
      return (
        <path d="M10 11C11-2 29-2 30 11c13-1 13 15 5 18-1 9-10 10-15 6-6 4-15 3-15-6-9-3-7-18 5-18Z" />
      );
    case 3:
      return (
        <path d="M17 2Q20 1 23 2L36 7Q39 8 39 11V30Q39 33 36 34L23 38Q20 39 17 38L4 34Q1 33 1 30V11Q1 8 4 7Z" />
      );
    default:
      return <path d="M14 5Q20-5 26 5L38 28Q44 39 20 39T2 28Z" />;
  }
}

export interface AgentBotProps {
  botId: number;
  size?: number;
  tileSize?: number;
  active?: boolean;
  className?: string;
}

export function AgentBot({ botId, size = 22, tileSize, active = false, className = '' }: AgentBotProps) {
  const safeId = ((botId % BOT_COLORS.length) + BOT_COLORS.length) % BOT_COLORS.length;
  const color = BOT_COLORS[safeId]!;
  const shape = SHAPE_MAP[safeId] ?? 0;

  const svg = (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={`inline-block shrink-0 overflow-visible ${className}`}
      animate={active ? { y: [0, -2.5, 0], rotate: [0, -3, 3, 0] } : { y: 0, rotate: 0 }}
      transition={
        active
          ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' }
          : { duration: 0.25 }
      }
    >
      <g fill={color}>
        <BotBody shape={shape} />
      </g>
      <g stroke="white" strokeWidth="5.1" strokeLinecap="round">
        <path d="M15.5 17v6M24.5 17v6" />
      </g>
    </motion.svg>
  );

  if (!tileSize) return svg;

  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center bg-[#2c2d30] ${
        active ? 'agent-active-halo ring-1 ring-[#82d1af]/70' : 'ring-1 ring-white/8'
      }`}
      style={{
        width: tileSize,
        height: tileSize,
        borderRadius: Math.round(tileSize * 0.24),
      }}
    >
      {svg}
      {active && (
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#82d1af] ring-2 ring-[#171717]">
          <span className="absolute inset-0 animate-ping rounded-full bg-[#82d1af] opacity-75" />
        </span>
      )}
    </span>
  );
}
