import { ToastProvider } from '../ui/toast';
import BrandSection from './BrandSection';
import ButtonsSection from './ButtonsSection';
import ChoicesSection from './ChoicesSection';
import ConfirmSection from './ConfirmSection';
import FeedbackSection from './FeedbackSection';
import FieldsSection from './FieldsSection';
import NavigationSection from './NavigationSection';
import SelectsSection from './SelectsSection';
import TokensSection from './TokensSection';

// Página de muestra del catálogo de piezas: se revisa aquí antes de rediseñar pantallas.
export default function ComponentShowcase() {
  return (
    <ToastProvider>
      <div className="flex flex-col gap-10">
        <BrandSection />
        <TokensSection />
        <ButtonsSection />
        <FieldsSection />
        <SelectsSection />
        <ChoicesSection />
        <FeedbackSection />
        <NavigationSection />
        <ConfirmSection />
      </div>
    </ToastProvider>
  );
}
