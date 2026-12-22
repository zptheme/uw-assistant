// zod + react-hook-form 统一封装（处理 input/output 分裂）
// EXPORTS: useZodForm
import { useForm, type UseFormProps } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';

export function useZodForm<S extends z.ZodType, TContext = unknown>(
  schema: S,
  options: Omit<UseFormProps<z.input<S>, TContext, z.output<S>>, 'resolver'>,
) {
  return useForm<z.input<S>, TContext, z.output<S>>({
    resolver: zodResolver(schema),
    ...options,
  });
}
