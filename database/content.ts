/**
 * Initial site content, migrated from the previous site, the client's briefing
 * (site-esquina.docx), the identity manual and the client's change requests.
 * The seed inserts it once; afterwards the admin panel owns every text here.
 */

export const SITE = {
  phoneDisplay: "(61) 98191-0353",
  whatsapp: "5561981910353",
  email: "contato@esquinadacachacadf.com.br",
  street: "SCRN 704/705, Bloco D, Loja 42",
  district: "Asa Norte",
  city: "Brasília",
  region: "DF",
  postalCode: "",
  latitude: -15.775198,
  longitude: -47.890341,
  hours: [{ days: "Terça a domingo", time: "18h às 0h" }],
  instagram: "esquinadacachacadf",
  facebook: "esquinadacachacadf",
  googleMapsUrl: "https://www.google.com/maps/place/SCRN+704%2F705+Bloco+D,+Loja+42+Asa+Norte+%E2%80%93+Bras%C3%ADlia%2FDF",
  wazeUrl: "https://www.waze.com/pt-BR/live-map/directions/br/df/scrn-704705-bloco-d?navigate=yes&q=SCRN+704%2F705+Bloco+D+Loja+42+Bras%C3%ADlia",
  directions: "A Esquina da Cachaça fica no andar de cima do restaurante Esquina Mineira, na comercial da 704/705 Norte.",
};

export const HOME = {
  heroTitle: "Comida brasileira harmonizada com cachaça.",
  heroSubtitle: "Um encontro entre sabores, tradição e cultura brasileira.",
  heroImage: "salao-prateleiras",
  signature: "Onde a tradição brasileira encontra o sabor, a cultura e a arte da harmonização.",
};

export const CLUB = {
  enabled: true,
  priceCents: 8900,
  headline: "Seja parte da Esquina o ano inteiro.",
  intro: "Vire parte da Esquina o ano inteiro: benefícios exclusivos, encontros com produtores e descontos no empório. Cancelamento livre a qualquer momento.",
  perks: [
    "Camisa exclusiva do clube na adesão",
    "Cartão Black: 5 doses de cachaça por dia e 10% de desconto no empório",
    "Grupo de WhatsApp privativo com especialistas e produtores",
    "Um encontro mensal exclusivo com produtor convidado",
    "Acesso antecipado a lançamentos, cursos e eventos",
  ],
  benefits: [
    { title: "Passaporte", description: "Acesso a experiências exclusivas." },
    { title: "Camisa Oficial", description: "Vista a tradição. Vista Esquina." },
    { title: "Barris", description: "Participe das decisões e colha os resultados." },
    { title: "Cartão Black", description: "Benefícios e privilégios de membro." },
  ],
};

export const STORE = {
  originPostalCode: "70730640",
  pickupEnabled: true,
  pickupInstructions:
    "Retirada na Esquina da Cachaça (SCRN 704/705, Bloco D, Loja 42, Asa Norte) depois da confirmação da equipe. Leve um documento com foto: a entrega é feita somente a maiores de 18 anos.",
  quoteValidityDays: 5,
};

export const PAYMENTS = { pix: true, creditCard: true, boleto: false, holdMinutes: 60, boletoHoldDays: 5 };

export const COURSES = {
  agendaNotice: "Fique atento à nossa agenda de cursos exclusivos.",
  intro: "Aprenda com quem vive a cachaça. Modalidades para todos os perfis, do curioso ao profissional.",
  modalities: [
    { title: "Gastronomia", description: "Cozinha brasileira e harmonização com cachaça." },
    { title: "Coquetelaria", description: "Drinks autorais com cachaça artesanal." },
    { title: "Sommelier", description: "Avaliação sensorial e curadoria de rótulos." },
    { title: "Master Blender", description: "Técnicas de blend e envelhecimento." },
    { title: "Dono de Cachaça", description: "Empreendedorismo no setor cachaceiro." },
  ],
};

export const FOUNDERS = [
  {
    name: "Clayton Machado",
    title: "Mestre cachaceiro",
    photo: "retrato-clayton",
    instagram: "souesquinamineira",
    summary: "Natural de Mercês (MG), à frente do Esquina Mineira há mais de 40 anos. Curador de uma das maiores coleções de cachaça do Centro-Oeste.",
    biography: `Empresário de destaque em Brasília, Clayton Machado é natural de Mercês, em Minas Gerais, e vive na capital há mais de 30 anos. Com longa trajetória no setor de bares e restaurantes, presidiu o Sindhobar, sindicato patronal do setor, por 14 anos.

Seu restaurante, o Esquina Mineira, é referência há mais de 40 anos, reconhecido pela culinária mineira com mais de 12 tipos de carne, pelo atendimento impecável e pela acolhida calorosa de sua esposa, Val, e dele próprio.

Apaixonado pela cachaça de alambique desde a infância, idealizou a Esquina da Cachaça como espaço de celebração da cultura brasileira.

> Nosso objetivo é dar à cachaça o lugar que ela merece: ao lado dos grandes destilados do mundo, com história, técnica e afeto.`,
  },
  {
    name: "Diego Peixoto Jacob",
    title: "Gastronomia e harmonização",
    photo: "retrato-diego",
    instagram: "",
    summary: "Especialista em charcutaria e harmonização, com passagem pelas cozinhas de Erick Jacquin e Alex Atala.",
    biography: `Diego Peixoto Jacob iniciou sua trajetória na gastronomia aos 17 anos, construindo uma experiência profissional que passa pela hotelaria, cozinhas industriais, lanchonetes, pizzarias e bistrôs.

Em 2007, foi estagiário do chef Erick Jacquin e, em 2009, do chef Alex Atala, experiências que contribuíram para sua formação gastronômica.

Especialista em charcutaria e harmonização, atualmente está à frente do restaurante dos Senadores e passa a integrar a Esquina da Cachaça, trazendo sua experiência e conhecimento para o projeto.`,
  },
  {
    name: "João Faria",
    title: "Criação e experiência",
    photo: "retrato-joao",
    instagram: "joaoremedin",
    summary: "Curador de experiências e da identidade da Esquina, à frente da cachaça Remedin, premiada nacionalmente.",
    biography: `Empresário e filho de Cid Faria, João seguia a carreira de publicidade do pai até perceber o grande potencial da cachaça que a família produzia: o pai, apaixonado por cachaças, deixou de comprar suas marcas preferidas e passou a beber apenas a própria.

Em 2022, deixou a publicidade e, desde então, a Remedin coleciona conquistas, incluindo o prêmio CNA/SEBRAE Artesanal de melhor cachaça branca do Brasil. Em apenas 4 anos, a marca soma 18 premiações nacionais.

Na Esquina, é responsável pela curadoria de experiências e pela identidade visual, e desenvolveu o conceito de centro cultural etílico: um espaço onde a bebida é o ponto de partida para conhecer histórias, produtores, regiões e tradições.

> A cachaça é uma linguagem. Aqui, traduzimos essa linguagem em prato, em palco, em prosa e em encontro.`,
  },
];

export const PARTNERS = [
  {
    name: "ANPAQ",
    tier: "extra_premium" as const,
    logo: "logo-anpaq",
    url: "",
    description: "Associação Nacional dos Produtores e Integrantes da Cadeia da Cachaça de Alambique de Qualidade.",
  },
  { name: "Cachaçaria Lamparina", tier: "premium" as const, logo: "logo-lamparina", url: "", description: "Bar temático e coquetelaria autoral." },
  { name: "Esquina Mineira", tier: "premium" as const, logo: "logo-esquina-mineira", url: "", description: "Tradição em comida mineira autêntica." },
  {
    name: "Cachaça Remedin",
    slug: "cachaca-remedin",
    tier: "premium" as const,
    logo: "logo-remedin",
    url: "",
    description: "Tradição artesanal em alambique de cobre.",
  },
];

export const POST_CATEGORIES = [
  { slug: "noticias-da-esquina", name: "Notícias da Esquina" },
  { slug: "cachaca", name: "Cachaça" },
  { slug: "cultura-brasileira", name: "Cultura brasileira" },
  { slug: "gastronomia", name: "Gastronomia" },
  { slug: "harmonizacao", name: "Harmonização" },
  { slug: "historia", name: "História" },
  { slug: "eventos", name: "Eventos" },
  { slug: "curiosidades", name: "Curiosidades" },
];

// The previous site showed these without dates; they are dated with the
// opening (13/09/2026) and the dates are listed for the client to confirm.
export const POSTS = [
  {
    slug: "esquina-da-cachaca-abre-as-portas",
    category: "noticias-da-esquina",
    cover: "fachada-letreiro",
    publishedAt: "2026-09-13T12:00:00-03:00",
    title: "Esquina da Cachaça abre as portas em 13 de setembro",
    excerpt: "Brasília ganha um novo ponto de encontro dedicado ao destilado mais brasileiro de todos, na Asa Norte.",
    body: `Em **13 de setembro de 2026**, Brasília ganha um novo ponto de encontro dedicado ao destilado mais brasileiro de todos. A Esquina da Cachaça inaugura na SCRN 704/705, Asa Norte, com programação especial, harmonizações e a presença de produtores parceiros.

## Programação de abertura

A noite conta com degustação guiada, conversa com os fundadores, música ao vivo e o primeiro brinde oficial do Clube dos Fundadores.`,
  },
  {
    slug: "parceria-com-a-anpaq",
    category: "cachaca",
    cover: "estante-acervo",
    publishedAt: "2026-09-13T12:00:00-03:00",
    title: "Parceria com a ANPAQ traz alambiques certificados",
    excerpt: "Cachaças com origem rastreada e certificação artesanal, além de eventos e masterclasses em conjunto.",
    body: `A Esquina da Cachaça firma parceria oficial com a **Associação Nacional dos Produtores e Integrantes da Cadeia Produtiva da Cachaça de Alambique (ANPAQ)**, garantindo no cardápio cachaças com origem rastreada e certificação artesanal.

A parceria abre espaço também para eventos conjuntos, masterclasses e a chegada de rótulos premiados ao bar.`,
  },
  {
    slug: "primeira-turma-de-sommelier-de-cachaca",
    category: "noticias-da-esquina",
    cover: "dose-servida",
    publishedAt: "2026-09-13T12:00:00-03:00",
    title: "Primeira turma de Sommelier de Cachaça",
    excerpt: "Da matéria-prima ao serviço, passando por harmonizações e pela história do destilado.",
    body: `A Esquina prepara a **primeira turma do curso de Sommelier de Cachaça**, em parceria com instrutores certificados. O conteúdo cobre da matéria-prima ao serviço, passando por harmonizações e pela história do destilado.

As turmas serão reduzidas, para garantir aulas práticas. Fique atento à nossa agenda de cursos exclusivos.`,
  },
  {
    slug: "tres-alambiques-historicos-chegam-ao-bar",
    category: "cultura-brasileira",
    cover: "torre-barris",
    publishedAt: "2026-09-13T12:00:00-03:00",
    title: "Coletiva mineira: três alambiques históricos chegam ao bar",
    excerpt: "Produções limitadas, envelhecidas em madeiras nativas, com nota técnica completa no menu.",
    body: `Em parceria com o Esquina Mineira, três alambiques tradicionais de Minas Gerais terão rótulos exclusivos na casa: produções limitadas, envelhecidas em madeiras nativas, com nota técnica completa no menu.

> É um respiro de Minas dentro do cerrado.

A frase é de Clayton Machado, sobre a chegada das novas referências.`,
  },
];

export const GALLERY = {
  espaco: [
    "salao-prateleiras",
    "fachada-letreiro",
    "barril-amburana",
    "prateleira-luz",
    "alambique-cobre",
    "salao-teto-palha",
    "torre-barris",
    "sala-de-blend",
    "torresmo-cobre",
    "escada-so-trem-bao",
    "dose-servida",
    "estante-acervo",
    "cozinha-arco",
    "copo-garrafa",
    "salao-verde",
    "rotulos-remedin",
    "caneca-logo",
    "bar-luminarias",
    "revista-materia",
    "equipe-mesa",
    "barris-salao",
    "mesa-tabuleiro",
    "rotulo-boi",
    "acervo-balcao",
    "anotacoes",
  ],
  momentos: [
    "momento-brinde-estande",
    "momento-selfie-brinde",
    "momento-pescaria-margem",
    "momento-tucunare",
    "momento-gole",
    "momento-premiacao",
    "momento-evento-grupo",
    "momento-certificados",
    "momento-gravacao-alambique",
    "momento-entrevista-alambique",
    "momento-dourado-barco",
    "momento-dourado-rio",
    "momento-pesca-noturna",
    "momento-pesca-jovem",
    "momento-pesca-barco",
    "momento-garrafa-remedin",
    "momento-estudio",
    "momento-pesca-noite",
    "momento-carne-cachaca",
    "momento-selfie-evento",
  ],
};

const CONTACT = "contato@esquinadacachacadf.com.br";

export const PAGES = [
  {
    slug: "a-esquina",
    cover: "salao-teto-palha",
    title: "A Esquina",
    lead: "Um ponto de encontro entre o passado e o presente, onde a cachaça é celebrada como símbolo da identidade brasileira.",
    requiresApproval: false,
    body: `A Esquina da Cachaça nasceu no mesmo endereço, precisamente sobre o renomado Esquina Mineira, um dos restaurantes mais tradicionais de Brasília. Há mais de 40 anos, Clayton Machado e seu restaurante são a essência da cultura mineira na capital, unindo culinária autêntica, receptividade calorosa e, claro, cachaça de qualidade.

Valorizar a bebida mais brasileira sempre foi um desejo. Em homenagem ao irmão, Turú, Clayton procurou a cachaçaria Remedin para criar a edição exclusiva **Tio Turú**, estreitando os laços com a família mais ligada à cachaça em Brasília. João e Cid Faria, pai e filho produtores da Remedin, abraçaram a ideia e desenvolveram para o Esquina Mineira as cachaças **Esquina Mineira** e **Esquina Mineira Defumada**, além de registrar a **Esquina Mineira Premium**.

A parceria entre as duas famílias mineiras deu origem a um projeto que vai além do negócio: a promoção e a consolidação de uma cultura ligada à própria história do Brasil.

> Mais do que um bar, somos um ponto de encontro onde a tradição mineira da cachaça de alambique vira conversa, música e afeto em cada gole.

## Conceito

A Esquina da Cachaça, Centro Cultural Etílico, une tradição mineira, cultura e experiência sensorial. Mais do que um espaço de degustação, é um ponto de encontro entre o passado e o presente, onde a cachaça é celebrada como símbolo da identidade brasileira.

A palavra Esquina traduz a ideia de convivência e troca, essência de um projeto que busca aproximar pessoas, histórias e sabores. Aqui, cada barril, cada rótulo e cada gole conta uma história, e cada visitante é recebido como parte da família.`,
  },
  {
    slug: "restaurante",
    cover: "salao-amplo",
    title: "Restaurante",
    lead: "Comida brasileira harmonizada com as melhores cachaças do Brasil.",
    requiresApproval: false,
    body: `Na Esquina, cada prato chega à mesa com uma sugestão de dose para harmonizar. A cozinha valoriza a tradição brasileira e a herança mineira da casa, com pratos como tutu, frango com quiabo, costelinha, leitão e galinhada.

A harmonização é guiada por quem conhece a bebida: sabores, ingredientes e madeiras de envelhecimento conversam para que a cachaça realce o prato, e o prato revele a cachaça.

## Para a sua visita

- Ambiente rústico e acolhedor, inspirado nas antigas vendas de Minas Gerais
- Eventos privativos, almoços corporativos e celebrações sob consulta
- Reservas pelo WhatsApp`,
  },
  {
    slug: "bar-lamparina",
    cover: "dose-servida",
    title: "Bar Lamparina",
    lead: "Drinks autorais com cachaças artesanais, música ao vivo e ambiente para encontros memoráveis.",
    requiresApproval: false,
    body: `A carta de drinks leva a assinatura da Lamparina, bar especializado que trabalha apenas com cachaça.

- Cartas de drinks com cachaças brancas, envelhecidas e premiadas
- Coquetelaria autoral assinada por bartenders especialistas
- Música ao vivo em noites selecionadas: samba de raiz, MPB e choro
- Happy hour, eventos privativos e degustações guiadas

Confira a agenda semanal nas redes sociais.`,
  },
  {
    slug: "emporio",
    cover: "estante-acervo",
    title: "Empório",
    lead: "Cachaças selecionadas, queijos, charcutaria e presentes prontos, com atendimento especializado.",
    requiresApproval: false,
    body: `O empório reúne uma seleção de cachaças de pequenos produtores de todo o Brasil, com atendimento especializado para indicar a dose certa para cada paladar e cada harmonização.

- Atendimento especializado por sommeliers de cachaça
- Curadoria de rótulos artesanais de todo o Brasil
- Kits para datas festivas: Dia dos Pais, Natal e aniversários
- Presentes corporativos personalizados

As compras são feitas na loja ou pelo WhatsApp. Venda de bebidas alcoólicas somente para maiores de 18 anos.`,
  },
  {
    slug: "privacidade",
    title: "Política de privacidade",
    lead: "Como a Esquina da Cachaça trata os dados pessoais de quem visita o site, fala com a gente ou se inscreve em cursos, eventos e no Clube.",
    requiresApproval: true,
    body: `Esta política segue a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018, LGPD).

## Quais dados tratamos e para quê

- **Formulário de contato e de interesse em cursos:** nome, e-mail, telefone (opcional) e mensagem, para responder ao seu pedido.
- **Inscrições, compras e Clube:** nome, e-mail, telefone, CPF ou CNPJ e dados do pedido, para emitir a cobrança, confirmar a inscrição e cumprir obrigações legais e fiscais.
- **Newsletter Pingou Notícia:** e-mail e registro do seu consentimento, para enviar novidades. Você pode cancelar a qualquer momento pelo link presente em cada mensagem.
- **Segurança:** registros técnicos mínimos, como o identificador anônimo de tentativas de acesso, para evitar abuso e fraude.

Não pedimos nem armazenamos número de cartão, código de segurança ou dados bancários: o pagamento é feito no ambiente do Asaas, instituição de pagamento responsável por esses dados.

## Com quem compartilhamos

- **Asaas Gestão Financeira**, para processar cobranças por Pix, cartão ou boleto.
- **Provedores de hospedagem, banco de dados e e-mail**, que operam os nossos sistemas sob contrato.

Não vendemos dados pessoais.

## Por quanto tempo guardamos

- Mensagens de contato: até 2 anos após o atendimento.
- Pedidos, pagamentos e dados fiscais: pelo prazo exigido pela legislação fiscal e contábil.
- Newsletter: até você cancelar a inscrição.

## Seus direitos

Você pode pedir confirmação de tratamento, acesso, correção, anonimização, portabilidade, eliminação de dados tratados com base no consentimento, informação sobre compartilhamento e revogação do consentimento. Escreva para [${CONTACT}](mailto:${CONTACT}) ou use o formulário de contato com o assunto Privacidade. Responderemos em até 15 dias.

## Cookies

Usamos apenas cookies essenciais. Veja a [Política de cookies](/cookies).`,
  },
  {
    slug: "cookies",
    title: "Política de cookies",
    lead: "O site usa somente o necessário para funcionar.",
    requiresApproval: true,
    body: `## Cookies essenciais

- **Sessão administrativa:** mantém a equipe da Esquina conectada ao painel. Não é usado para visitantes.

Não usamos cookies de publicidade nem de rastreamento. O site não carrega ferramentas de análise de terceiros.

## Conteúdo de terceiros

O mapa da página de contato é carregado do OpenStreetMap somente quando você toca em **Mostrar mapa**. Os botões de WhatsApp, Google Maps, Waze e redes sociais levam a sites externos, que têm políticas próprias.

Se no futuro adotarmos ferramentas de análise, elas só serão ativadas com o seu consentimento, e esta política será atualizada antes disso.`,
  },
  {
    slug: "termos",
    title: "Termos de uso",
    lead: "Condições para usar o site e comprar cursos, eventos e a assinatura do Clube.",
    requiresApproval: true,
    body: `## Uso do site

O conteúdo do site, incluindo textos, fotografias e a identidade visual da Esquina da Cachaça, é protegido por direitos autorais e não pode ser reproduzido sem autorização.

## Maioridade

Cursos, eventos, degustações e o Clube envolvem bebidas alcoólicas e são destinados exclusivamente a maiores de 18 anos. Ao comprar, você declara ter 18 anos ou mais; poderemos pedir documento com foto na entrada.

## Compras

O preço exibido no momento da compra é o valor cobrado. A vaga em cursos e eventos fica reservada por tempo limitado enquanto o pagamento é concluído e é confirmada somente após a confirmação do pagamento pelo Asaas. Você recebe a confirmação por e-mail.

## Cancelamento e reembolso

Veja a [Política de cancelamento](/cancelamento) e a [Política de reembolso](/reembolso).

## Contato

[${CONTACT}](mailto:${CONTACT})`,
  },
  {
    slug: "cancelamento",
    title: "Política de cancelamento",
    lead: "Como cancelar uma inscrição ou a assinatura do Clube.",
    requiresApproval: true,
    body: `## Cursos e eventos

- Você pode desistir de uma compra feita pelo site em até 7 dias após o pagamento, conforme o artigo 49 do Código de Defesa do Consumidor, desde que a atividade ainda não tenha acontecido.
- Para cancelar, escreva para [${CONTACT}](mailto:${CONTACT}) informando o código do pedido.
- Se a Esquina cancelar ou adiar uma atividade, você pode escolher entre a nova data ou o reembolso integral.

## Clube Esquina da Cachaça

A assinatura pode ser cancelada a qualquer momento, sem multa. O cancelamento interrompe as cobranças seguintes; os benefícios valem até o fim do período já pago.`,
  },
  {
    slug: "reembolso",
    title: "Política de reembolso",
    lead: "Prazos e forma de devolução dos valores.",
    requiresApproval: true,
    body: `- **Pix:** devolução para a conta de origem, em até 7 dias úteis após a aprovação do pedido.
- **Cartão de crédito:** estorno solicitado à operadora em até 7 dias úteis; o crédito aparece na fatura conforme o prazo do emissor do cartão.
- **Boleto:** devolução por transferência para conta indicada pelo titular da compra.

Pagamentos feitos depois do prazo de reserva de vaga, quando a atividade já estiver lotada, são devolvidos integralmente.

Pedidos de reembolso: [${CONTACT}](mailto:${CONTACT}).`,
  },
  {
    slug: "consumo-responsavel",
    title: "Consumo responsável",
    lead: "Cachaça é cultura, e cultura se aprecia com moderação.",
    requiresApproval: true,
    body: `- Venda e consumo de bebidas alcoólicas somente para maiores de 18 anos.
- Se beber, não dirija. Combine a volta com um motorista que não bebeu, use táxi, aplicativo ou transporte público.
- Beba água entre as doses e coma bem: a harmonização existe para isso.
- Gestantes e pessoas em tratamento com medicamentos não devem consumir bebidas alcoólicas.

Precisa de apoio? Os Alcoólicos Anônimos atendem pelo site [aa.org.br](https://www.aa.org.br) e o CVV pelo telefone 188.`,
  },
];
