"use client"

import type React from "react"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { FileText, Upload, Download, CheckCircle, AlertCircle, Clock, CreditCard } from "lucide-react"

interface ApiError {
  error: string
  type?: string
  details?: string
}

export default function ReportProcessor() {
  const [file, setFile] = useState<File | null>(null)
  const [processing, setProcessing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [errorType, setErrorType] = useState<string | null>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (selectedFile) {
      if (selectedFile.size > 10 * 1024 * 1024) {
        setError("Arquivo muito grande. Tamanho máximo: 10MB")
        setErrorType("file_size")
        return
      }

      // Verificar formato do arquivo
      const allowedTypes = [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
        "application/vnd.ms-excel", // .xls
        "text/csv", // .csv
        "application/csv",
      ]

      if (!allowedTypes.includes(selectedFile.type) && !selectedFile.name.match(/\.(xlsx|xls|csv)$/i)) {
        setError("Formato não suportado. Use apenas Excel (.xlsx, .xls) ou CSV")
        setErrorType("file_type")
        return
      }

      setFile(selectedFile)
      setError(null)
      setErrorType(null)
      setResult(null)
    }
  }

  const processFile = async () => {
    if (!file) return

    setProcessing(true)
    setProgress(0)
    setError(null)
    setErrorType(null)

    try {
      const formData = new FormData()
      formData.append("file", file)

      // Simular progresso
      const progressInterval = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 90) {
            clearInterval(progressInterval)
            return 90
          }
          return prev + 10
        })
      }, 500)

      const response = await fetch("/api/process-report", {
        method: "POST",
        body: formData,
      })

      clearInterval(progressInterval)
      setProgress(100)

      if (!response.ok) {
        const errorData: ApiError = await response.json()
        setErrorType(errorData.type || "unknown")
        throw new Error(errorData.error || "Erro ao processar arquivo")
      }

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      setResult(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido")
    } finally {
      setProcessing(false)
    }
  }

  const downloadResult = () => {
    if (result) {
      const link = document.createElement("a")
      link.href = result
      link.download = `relatorio_padronizado_${Date.now()}.csv`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    }
  }

  const getErrorIcon = () => {
    switch (errorType) {
      case "rate_limit":
        return <Clock className="h-4 w-4" />
      case "overloaded":
        return <Clock className="h-4 w-4" />
      case "format_error":
        return <FileText className="h-4 w-4" />
      case "quota_exceeded":
        return <CreditCard className="h-4 w-4" />
      case "auth_error":
        return <AlertCircle className="h-4 w-4" />
      default:
        return <AlertCircle className="h-4 w-4" />
    }
  }

  const getErrorVariant = () => {
    switch (errorType) {
      case "rate_limit":
        return "default" as const
      case "overloaded":
        return "default" as const
      case "format_error":
        return "default" as const
      case "quota_exceeded":
        return "destructive" as const
      case "auth_error":
        return "destructive" as const
      default:
        return "destructive" as const
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-8">
          <div className="flex items-center justify-center mb-4">
            <FileText className="h-12 w-12 text-blue-600 mr-3" />
            <h1 className="text-4xl font-bold text-gray-900">Processador de Relatórios IA</h1>
          </div>
          <p className="text-lg text-gray-600">
            Padronize relatórios de ordens de serviço usando inteligência artificial
          </p>
        </div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Upload className="h-5 w-5 mr-2" />
              Upload do Arquivo
            </CardTitle>
            <CardDescription>
              Selecione um arquivo Excel (.xlsx, .xls) ou CSV com os dados das ordens de serviço
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="file-upload">Arquivo</Label>
              <Input
                id="file-upload"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                disabled={processing}
              />
            </div>

            {file && (
              <div className="flex items-center text-sm text-gray-600">
                <FileText className="h-4 w-4 mr-2" />
                {file.name} ({(file.size / 1024).toFixed(1)} KB)
              </div>
            )}

            {error && (
              <Alert variant={getErrorVariant()}>
                {getErrorIcon()}
                <AlertDescription>
                  {error}
                  {errorType === "rate_limit" && (
                    <div className="mt-2 text-sm">
                      <strong>Dica:</strong> Aguarde alguns minutos antes de tentar novamente.
                    </div>
                  )}
                  {errorType === "overloaded" && (
                    <div className="mt-2 text-sm">
                      <strong>Dica:</strong> O modelo Gemini está temporariamente sobrecarregado. Aguarde alguns minutos
                      e tente novamente.
                    </div>
                  )}
                  {errorType === "format_error" && (
                    <div className="mt-2 text-sm">
                      <strong>Dica:</strong> Verifique se o arquivo está no formato correto (CSV com cabeçalhos) e não
                      está corrompido.
                    </div>
                  )}
                  {errorType === "quota_exceeded" && (
                    <div className="mt-2 text-sm">
                      <strong>Solução:</strong> Verifique sua conta do Google AI Studio em{" "}
                      <a
                        href="https://aistudio.google.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:no-underline"
                      >
                        aistudio.google.com
                      </a>
                    </div>
                  )}
                  {errorType === "auth_error" && (
                    <div className="mt-2 text-sm">
                      <strong>Como configurar:</strong>
                      <br />
                      1. Acesse{" "}
                      <a
                        href="https://aistudio.google.com/app/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:no-underline"
                      >
                        Google AI Studio
                      </a>
                      <br />
                      2. Crie uma nova chave de API (gratuita)
                      <br />
                      3. Adicione a chave na variável GOOGLE_GENERATIVE_AI_API_KEY
                    </div>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <Button onClick={processFile} disabled={!file || processing} className="w-full">
              {processing ? "Processando..." : "Processar Relatório"}
            </Button>
          </CardContent>
        </Card>

        {processing && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Processando...</CardTitle>
              <CardDescription>A IA está padronizando os dados do seu relatório</CardDescription>
            </CardHeader>
            <CardContent>
              <Progress value={progress} className="w-full" />
              <p className="text-sm text-gray-600 mt-2">{progress}% concluído</p>
            </CardContent>
          </Card>
        )}

        {result && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center text-green-600">
                <CheckCircle className="h-5 w-5 mr-2" />
                Processamento Concluído
              </CardTitle>
              <CardDescription>Seu relatório foi padronizado com sucesso</CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={downloadResult} className="w-full">
                <Download className="h-4 w-4 mr-2" />
                Baixar Relatório Padronizado
              </Button>
            </CardContent>
          </Card>
        )}

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Formato de Saída</CardTitle>
            <CardDescription>O relatório padronizado conterá as seguintes colunas:</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
              <div>• Número O.S.</div>
              <div>• Data Abertura O.S. (YYYY-MM-DD)</div>
              <div>• Data Fechamento da O.S. (YYYY-MM-DD)</div>
              <div>• CPF/CNPJ Cliente (apenas números)</div>
              <div>• Nome Cliente (sem caracteres especiais)</div>
              <div>• WhatsApp Cliente (apenas números)</div>
              <div>• E-mail Cliente</div>
              <div>• Gênero Cliente (M/F)</div>
              <div>• Data de Nascimento (YYYY-MM-DD)</div>
              <div>• Placa</div>
              <div>• KM (numérico)</div>
              <div>• Modelo</div>
              <div>• Total O.S. (formato 0.00)</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
