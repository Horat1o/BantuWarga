import type { MemberLocation } from '../models/memberLocation';

interface MemberAvatarProps {
  member: MemberLocation;
  sizePx?: number;
}

export function MemberAvatar({ member, sizePx = 44 }: MemberAvatarProps) {
  const trimmed = member.name.trim();
  const initial = trimmed.length > 0 ? trimmed[0].toUpperCase() : '?';

  if (member.avatarPath) {
    return (
      <img
        src={member.avatarPath}
        alt={member.name}
        style={{ width: sizePx, height: sizePx }}
        className="rounded-full object-cover shrink-0 bg-slate-200"
      />
    );
  }

  return (
    <div
      style={{
        width: sizePx,
        height: sizePx,
        backgroundColor: member.avatarColorHex || '#0F172A',
        fontSize: Math.round(sizePx * 0.36),
      }}
      className="rounded-full flex items-center justify-center text-white font-extrabold shrink-0 select-none"
    >
      {initial}
    </div>
  );
}
