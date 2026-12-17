export type Role = 'admin' | 'gestor' | 'almoxarifado' | 'licitacoes' | 'funcionario' | 'auditor'

export interface Instituicao {
  id: string
  nome: string
  cidade: string
  plano: string
  cor: string
}

export interface Setor {
  id: string
  nome: string
  instituicaoId: string
}

export interface Material {
  id: string
  codigo: string
  nome: string
  categoria: string
  estoqueAtual: number
  estoqueMinimo: number
  estoqueMaximo: number
  unidade: string
  fornecedor: string
  valorUnitario: number
  lote: string
  validade: string
  localizacao: string
  instituicaoId: string
  saldosPorSetor: Record<string, number>
}

export interface Memorando {
  id: string
  numero: string
  setorId: string
  solicitante: string
  itens: { materialId: string; quantidade: number }[]
  observacoes: string
  status: 'pendente' | 'aprovado' | 'rejeitado' | 'entregue'
  data: string
  instituicaoId: string
}

export interface Licitacao {
  id: string
  numero: string
  fornecedor: string
  vigenciaInicio: string
  vigenciaFim: string
  orcamentoGlobal: number
  saldoFinanceiro: number
  instituicaoId: string
}
