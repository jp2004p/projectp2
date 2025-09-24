import { type NextRequest, NextResponse } from "next/server"
import { generateObject } from "ai"
import { google } from "@ai-sdk/google"
import { z } from "zod"

// Schema para validação dos dados padronizados
const ReportRowSchema = z.object({
  numeroOS: z.string(),
  dataAberturaOS: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato YYYY-MM-DD"),
  dataFechamentoOS: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato YYYY-MM-DD"),
  cpfCnpjCliente: z.string().regex(/^\d+$/, "CPF/CNPJ deve conter apenas números"),
  nomeCliente: z.string(),
  whatsappCliente: z.string().regex(/^\d+$/, "WhatsApp deve conter apenas números"),
  emailCliente: z.string().email("E-mail inválido"),
  generoCliente: z.enum(["M", "F"]),
  dataNascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato YYYY-MM-DD"),
  placa: z.string(),
  km: z.number(),
  modelo: z.string(),
  totalOS: z.number(),
})

const ReportSchema = z.object({
  dados: z.array(ReportRowSchema),
})

function cleanCsvData(content: string): string {
  // Remove caracteres de controle e normaliza quebras de linha
  let cleaned = content.replace(/[\r\n]+/g, "\n").trim()

  // Se o arquivo começar com "csv" na primeira linha, remove
  if (cleaned.toLowerCase().startsWith("csv")) {
    const lines = cleaned.split("\n")
    cleaned = lines.slice(1).join("\n")
  }

  // Limita o tamanho para evitar rate limits (máximo 4000 caracteres)
  if (cleaned.length > 4000) {
    const lines = cleaned.split("\n")
    const limitedLines = []
    let totalLength = 0

    for (const line of lines) {
      if (totalLength + line.length > 4000) break
      limitedLines.push(line)
      totalLength += line.length
    }

    cleaned = limitedLines.join("\n")
  }

  return cleaned
}

export async function POST(request: NextRequest) {
  try {
    console.log("[v0] Iniciando processamento do relatório")

    // Verificar se a chave da API do Google está configurada
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      console.log("[v0] Chave da API do Google não encontrada")
      return NextResponse.json(
        {
          error:
            "Chave da API do Google não configurada. Adicione GOOGLE_GENERATIVE_AI_API_KEY nas variáveis de ambiente.",
        },
        { status: 500 },
      )
    }

    const formData = await request.formData()
    const file = formData.get("file") as File

    if (!file) {
      console.log("[v0] Nenhum arquivo enviado")
      return NextResponse.json({ error: "Nenhum arquivo enviado" }, { status: 400 })
    }

    console.log("[v0] Arquivo recebido:", file.name, "Tamanho:", file.size, "Tipo:", file.type)

    // Verificar tipo de arquivo
    const allowedTypes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
      "application/vnd.ms-excel", // .xls
      "text/csv", // .csv
      "application/csv",
    ]

    if (!allowedTypes.includes(file.type) && !file.name.match(/\.(xlsx|xls|csv)$/i)) {
      console.log("[v0] Tipo de arquivo não suportado:", file.type)
      return NextResponse.json(
        { error: "Tipo de arquivo não suportado. Use apenas arquivos Excel (.xlsx, .xls) ou CSV (.csv)" },
        { status: 400 },
      )
    }

    // Verificar tamanho do arquivo (máximo 10MB)
    if (file.size > 10 * 1024 * 1024) {
      console.log("[v0] Arquivo muito grande:", file.size)
      return NextResponse.json({ error: "Arquivo muito grande. Tamanho máximo permitido: 10MB" }, { status: 400 })
    }

    // Ler o conteúdo do arquivo
    const buffer = await file.arrayBuffer()
    const content = new TextDecoder().decode(buffer)

    console.log("[v0] Conteúdo do arquivo lido, primeiros 200 caracteres:", content.slice(0, 200))

    const cleanedContent = cleanCsvData(content)
    console.log("[v0] Dados limpos, tamanho:", cleanedContent.length)

    if (!cleanedContent || cleanedContent.length < 10) {
      console.log("[v0] Arquivo vazio ou muito pequeno")
      return NextResponse.json(
        { error: "Arquivo parece estar vazio ou corrompido. Verifique o conteúdo do arquivo." },
        { status: 400 },
      )
    }

    let result
    let attempts = 0
    const maxAttempts = 3
    const baseDelay = 2000 // 2 segundos

    while (attempts < maxAttempts) {
      try {
        attempts++
        console.log(`[v0] Tentativa ${attempts}/${maxAttempts} - Iniciando chamada para Google Gemini`)

        result = await generateObject({
          model: google("gemini-1.5-flash"),
          schema: ReportSchema,
          prompt: `Analise este arquivo CSV de ordens de serviço e converta para o formato JSON especificado.

IMPORTANTE: Retorne APENAS um JSON válido no formato exato especificado abaixo.

FORMATO OBRIGATÓRIO:
{
  "dados": [
    {
      "numeroOS": "string",
      "dataAberturaOS": "YYYY-MM-DD",
      "dataFechamentoOS": "YYYY-MM-DD", 
      "cpfCnpjCliente": "apenas números",
      "nomeCliente": "string",
      "whatsappCliente": "apenas números",
      "emailCliente": "email@exemplo.com",
      "generoCliente": "M ou F",
      "dataNascimento": "YYYY-MM-DD",
      "placa": "string",
      "km": number,
      "modelo": "string",
      "totalOS": number
    }
  ]
}

REGRAS PARA DADOS FALTANTES:
- Datas faltantes: use "1900-01-01"
- Números faltantes: use 0
- Textos faltantes: use "N/A"
- Gênero faltante: use "M"
- Email faltante: use "cliente@exemplo.com"

DADOS CSV:
${cleanedContent}`,
          maxRetries: 1,
          temperature: 0.1, // Reduzir criatividade para respostas mais consistentes
        })

        console.log("[v0] Resposta do Google Gemini recebida com sucesso")
        break // Sucesso, sair do loop
      } catch (aiError: any) {
        console.log(`[v0] Erro na tentativa ${attempts}:`, aiError.message)

        if (aiError.message?.includes("API key") || aiError.message?.includes("authentication")) {
          return NextResponse.json(
            {
              error: "Chave da API do Google inválida. Verifique sua chave do Google AI Studio.",
              type: "auth_error",
            },
            { status: 401 },
          )
        }

        if (aiError.message?.includes("quota") || aiError.message?.includes("limit")) {
          return NextResponse.json(
            {
              error:
                "Limite de uso da API do Google atingido. O free tier permite 1.500 requests por dia. Aguarde alguns minutos e tente novamente.",
              type: "rate_limit",
            },
            { status: 429 },
          )
        }

        if (aiError.message?.includes("overloaded") || aiError.message?.includes("busy")) {
          if (attempts < maxAttempts) {
            const delay = baseDelay * Math.pow(2, attempts - 1) // Backoff exponencial
            console.log(`[v0] Modelo sobrecarregado, aguardando ${delay}ms antes da próxima tentativa`)
            await new Promise((resolve) => setTimeout(resolve, delay))
            continue // Tentar novamente
          } else {
            return NextResponse.json(
              {
                error: "O modelo Gemini está temporariamente sobrecarregado. Tente novamente em alguns minutos.",
                type: "overloaded",
              },
              { status: 503 },
            )
          }
        }

        if (aiError.message?.includes("Invalid JSON") || aiError.message?.includes("JSON")) {
          if (attempts < maxAttempts) {
            console.log(`[v0] Resposta JSON inválida, tentando novamente com prompt simplificado`)
            await new Promise((resolve) => setTimeout(resolve, 1000))
            continue
          } else {
            return NextResponse.json(
              {
                error:
                  "Erro ao processar o arquivo. O formato pode estar corrompido ou muito complexo. Tente simplificar o arquivo ou usar um formato mais limpo.",
                type: "format_error",
              },
              { status: 400 },
            )
          }
        }

        // Se chegou na última tentativa, retornar erro genérico
        if (attempts >= maxAttempts) {
          return NextResponse.json(
            {
              error:
                "Erro ao processar com IA após múltiplas tentativas. Tente novamente mais tarde ou verifique o formato do arquivo.",
              type: "ai_error",
              details: aiError.message,
            },
            { status: 500 },
          )
        }
      }
    }

    console.log("[v0] Validando dados processados")

    // Validar se temos dados válidos
    if (!result?.object?.dados || result.object.dados.length === 0) {
      console.log("[v0] Nenhum dado válido encontrado")
      return NextResponse.json(
        {
          error:
            "Nenhum dado válido foi encontrado no arquivo. Verifique se o arquivo contém dados de ordens de serviço no formato correto.",
        },
        { status: 400 },
      )
    }

    console.log("[v0] Dados processados com sucesso, total de registros:", result.object.dados.length)

    // Converter para CSV
    const csvHeader = [
      "Número O.S.",
      "Data Abertura O.S.",
      "Data Fechamento da O.S.",
      "CPF/CNPJ Cliente",
      "Nome Cliente",
      "WhatsApp Cliente",
      "E-mail Cliente",
      "Gênero Cliente",
      "Data de Nascimento",
      "Placa",
      "KM",
      "Modelo",
      "Total O.S.",
    ].join(",")

    const csvRows = result.object.dados.map((row) =>
      [
        row.numeroOS,
        row.dataAberturaOS,
        row.dataFechamentoOS,
        row.cpfCnpjCliente,
        row.nomeCliente,
        row.whatsappCliente,
        row.emailCliente,
        row.generoCliente,
        row.dataNascimento,
        row.placa,
        row.km,
        row.modelo,
        row.totalOS.toFixed(2),
      ].join(","),
    )

    const csvContent = [csvHeader, ...csvRows].join("\n")

    console.log("[v0] CSV gerado com sucesso, tamanho:", csvContent.length)

    // Retornar o arquivo CSV
    return new NextResponse(csvContent, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="relatorio_padronizado.csv"',
      },
    })
  } catch (error) {
    console.error("[v0] Erro ao processar relatório:", error)
    return NextResponse.json(
      {
        error: "Erro interno do servidor ao processar o arquivo",
        type: "server_error",
      },
      { status: 500 },
    )
  }
}
