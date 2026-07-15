import { createFileRoute, Link } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <div className="home">
      <h1>Quick Local Cam</h1>
      <p>Stream your webcam to other browsers over the internet.</p>
      <Link to="/broadcaster">Start broadcasting</Link>
      <Link to="/viewer">Open viewer</Link>
    </div>
  )
}
