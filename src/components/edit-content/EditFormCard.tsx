import { Card, CardContent } from '@/components/ui/card';
import { FORM_CARD, FORM_CARD_CONTENT } from '../common/formCardClasses';

interface Props {
  children: React.ReactNode;
}

export function EditFormCard({ children }: Props) {
  return (
    <Card className={FORM_CARD}>
      <CardContent className={FORM_CARD_CONTENT}>{children}</CardContent>
    </Card>
  );
}
