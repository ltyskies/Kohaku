import type { SVGProps } from 'react'

/**
 * 琥珀（Kohaku）定制描边图标
 * 遵循 Lucide 24×24 线性图标规范：圆润水滴形琥珀轮廓 + 切面高光与天然内含光点
 */
export function AmberIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {/* 琥珀主体：温润水滴多面轮廓 */}
      <path d="M12 2.5C12 2.5 5 9.6 5 14.5a7 7 0 0 0 14 0C19 9.6 12 2.5 12 2.5Z" />
      {/* 内部弧形光泽折面 */}
      <path d="M9.1 14.2a3.3 3.3 0 0 1 1.6-3.1" />
      {/* 琥珀内含微光晶点 */}
      <circle cx="14.2" cy="15.4" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  )
}
