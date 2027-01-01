import { Download, FolderOpen, Globe, Stethoscope, Coffee, Languages, ChartColumn, Clapperboard, ShieldAlert, Paperclip, MessageCircle, Mail, ImageIcon, AudioLines } from "lucide-react";
import { samplePresets } from "@/data/samplePresets";
import NavLinks from "@/components/NavLinks";
import QuickAnswers from "@/components/QuickAnswers";
import Workbench from "@/components/Workbench";

const subjects = [Globe, Stethoscope, Coffee, Languages, ChartColumn, Clapperboard, ShieldAlert];

export default function Home() {
  return (
    <>
      <div hidden itemScope itemType="https://schema.org/SoftwareApplication">
        <meta itemProp="name" content="BriefReady"/>
        <meta itemProp="applicationCategory" content="BusinessApplication"/>
        <meta itemProp="operatingSystem" content="Web Browser"/>
        <meta itemProp="description" content="Check client requests against quoted evidence and clarify missing decisions."/>
        <div itemProp="offers" itemScope itemType="https://schema.org/Offer">
          <meta itemProp="price" content="0"/><meta itemProp="priceCurrency" content="INR"/>
        </div>
      </div>
      <Workbench links={<NavLinks/>}
        samples={samplePresets.map(({ id, label, badge, text }, index) => {
          const Subject = subjects[index];
          return { id, label, badge, text, icon: <Subject size={19} aria-hidden="true"/> };
        })}
        dock={{
          save: <Download size={15}/>, open: <FolderOpen size={15}/>,
          browse: <><Paperclip size={14}/><span>Attach file</span></>,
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
