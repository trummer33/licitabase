import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Estoque from './pages/Estoque'
import Memorandos from './pages/Memorandos'
import Licitacoes from './pages/Licitacoes'
import Notificacoes from './pages/Notificacoes'
import Admin from './pages/Admin'

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="estoque" element={<Estoque />} />
            <Route path="memorandos" element={<Memorandos />} />
            <Route path="licitacoes" element={<Licitacoes />} />
            <Route path="notificacoes" element={<Notificacoes />} />
            <Route path="admin" element={<Admin />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  )
}
