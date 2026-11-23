import { Hero } from '../components/ui/HubLayout.tsx'
import { ChartHub } from '../features/cards/ChartHub.tsx'

/** Every chart across boards, with the upload bar on top. */
export default function ChartsPage() {
  return (
    <ChartHub
      hero={
        <Hero title="모든 차트" subtitle="스크린샷을 올리면 메인 차트만 잘라 해설을 붙여 둡니다." />
      }
    />
  )
}
