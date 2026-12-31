import { Paperclip, MessageCircle, Mail, ImageIcon, AudioLines } from "lucide-react";
import { samplePresets } from "@/data/samplePresets";
import NavLinks from "@/components/NavLinks";
import QuickAnswers from "@/components/QuickAnswers";
import Workbench from "@/components/Workbench";

const softwareApplication = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "BriefReady",
  "applicationCategory": "BusinessApplication",
  "operatingSystem": "Web Browser",
  "description": "Verification first project brief review workbench that separates confirmed client requirements from unclear wording and missing decisions.",
  "offers": {
    "@type": "Offer",
    "price": "0",
    "priceCurrency": "INR"
  }
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json">{JSON.stringify(softwareApplication)}</script>
      <Workbench links={<NavLinks/>}
        samples={samplePresets.map(({ id, label, badge, text }) => ({ id, label, badge, text }))}
        dock={{
          browse: <><Paperclip size={15}/>Drop or browse</>,
          formats: [
            <span key="WhatsApp .txt"><MessageCircle size={15}/>WhatsApp .txt</span>,
            <span key="Email .eml"><Mail size={15}/>Email .eml</span>,
            <span key="Screenshot"><ImageIcon size={15}/>Screenshot</span>,
            <span key="Voice note"><AudioLines size={15}/>Voice note</span>,
          ],
        }}
      ><QuickAnswers/></Workbench>
    </>
  );
}
