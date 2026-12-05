import type {Metadata} from "next";
import "./style.css";
export const metadata:Metadata={title:"InsureCore | Insurance workspace",description:"Local insurance policy, underwriting and claims workspace"};
export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="en"><body>{children}</body></html>;
}
