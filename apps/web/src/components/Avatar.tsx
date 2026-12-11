// อักษรย่อ 2 ตัว (ชื่อเต็มแสดงเป็นข้อความข้าง ๆ เสมอ จึงซ่อนจาก Screen reader)
export const Avatar = ({ initials }: { initials: string }) => (
  <span
    aria-hidden="true"
    className="inline-grid size-6.5 shrink-0 place-items-center rounded-full bg-avatar text-2xs font-semibold text-ink"
  >
    {initials}
  </span>
)
