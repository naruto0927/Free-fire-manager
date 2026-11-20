import { Badge } from '@/components/ui/primitives';
import type { PaymentStatus } from '@/types/database';

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  switch (status) {
    case 'paid':
      return <Badge variant="success">Paid</Badge>;
    case 'partially_paid':
      return <Badge variant="info">Partially Paid</Badge>;
    case 'pending':
      return <Badge variant="warning">Pending</Badge>;
    case 'reversed':
      return <Badge variant="danger">Reversed</Badge>;
  }
}
