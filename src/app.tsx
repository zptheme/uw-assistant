// 应用根：只挂 Layout，页面由 Layout 按「层」渲染（见 routes.tsx 与 PageLayer）。
// MotionConfig reducedMotion="user"：系统开启「减少动态效果」时，全站位移动画自动退化为淡入淡出。
import { MotionConfig } from 'framer-motion';
import { Layout } from '@/components/Layout';

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Layout />
    </MotionConfig>
  );
}