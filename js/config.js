/* =========================================================
   CONFIGURAÇÃO DO CARDÁPIO — edite daqui
   =========================================================
   WHATSAPP_NUMBER: número privado do dono, só dígitos,
   com DDI 55. Pedidos abrem neste WhatsApp.

   ACAI_TAMANHOS / ACAI_BASES / ACAI_ACOMPANHAMENTOS
   e MENU: use um número em "preco" (ex.: 10) ou null
   para aparecer "consulte". Não invente preço.

   Loja, faixas da taxa e raio máximo: veja STORE_* e FEE_BANDS.
   ========================================================= */

const WHATSAPP_NUMBER = '556792361282'; // +55 67 9236-1282

/* ----- Loja (ponto de partida da entrega) -----
   Endereço: Rua Guilhermo Sória Ybanes, 387, Campo Grande, MS.
   O Nominatim/OSM não tem o número 387; usamos o centro da via
   residencial dessa rua (bairro Maria Aparecida Pedrossian).
   Se um dia tiver a coordenada exata, troque STORE_LAT e STORE_LON. */
const STORE_ADDRESS = 'Rua Guilhermo Sória Ybanes, 387, Campo Grande, MS';
const STORE_LAT = -20.4666724;
const STORE_LON = -54.5522907;
const STORE_GEOCODE_NOTE = 'Coordenada da rua (centro da via residencial). O número 387 não estava no OpenStreetMap.';

/* ----- Taxa de entrega por faixa de distância -----
   ATENÇÃO: essas faixas NÃO foram confirmadas pelo João como preço
   oficial. Foram uma sugestão da conversa anterior:
   "até 3 km R$ 5, de 3 a 6 km R$ 8, acima disso R$ 10".
   Edite os valores abaixo quando ele fechar os preços de verdade.
   ateKm: null = "acima da faixa anterior". */
const FEE_BANDS = [
  { ateKm: 3, valor: 5 },
  { ateKm: 6, valor: 8 },
  { ateKm: null, valor: 10 }
];

/* Distância máxima da loja, em km, para entrega automática.
   Acima disso o site mostra "fora da área de entrega, combine pelo WhatsApp".
   Este limite NÃO foi definido pelo João — é um valor configurável.
   Troque se quiser uma área maior ou menor. */
const MAX_DELIVERY_KM = 20;

const ACAI_TAMANHOS = [
  {
    id: 'copo',
    nome: 'Açaí no copo',
    descricao: '',
    preco: 10,
    promocao: true,
    emoji: '🍇',
    foto: 'img/acai-copo.jpg'
  }
];

const ACAI_BASES = [
  {
    id: 'acai',
    nome: 'Açaí',
    descricao: 'Açaí cremoso, feito na hora.'
  }
];

// Acompanhamentos que o João pediu. Sem preço informado = consulte.
const ACAI_ACOMPANHAMENTOS = [
  { id: 'nutella', nome: 'Nutella', preco: null, emoji: '🍫' },
  { id: 'leite-po', nome: 'Leite em pó', preco: null, emoji: '🥛' },
  { id: 'leite-cond', nome: 'Leite condensado', preco: null, emoji: '🍯' },
  { id: 'morango', nome: 'Morango', preco: null, emoji: '🍓' },
  { id: 'banana', nome: 'Banana', preco: null, emoji: '🍌' },
  { id: 'kiwi', nome: 'Kiwi', preco: null, emoji: '🥝' },
  { id: 'granola', nome: 'Granola', preco: null, emoji: '🌾', extra: 'Extra opcional' },
  { id: 'conf-choc', nome: 'Confeito de chocolate', preco: null, emoji: '🍪' },
  { id: 'conf-color', nome: 'Confeitos coloridos', preco: null, emoji: '✨' }
];

const MENU = [
  {
    id: 'drink-morango',
    categoria: 'Drinks',
    nome: 'Drink de morango',
    descricao: 'Drink geladinho de morango, feito na hora.',
    preco: 10,
    promocao: true,
    emoji: '🍓',
    foto: 'img/drink-morango.jpg'
  },
  {
    id: 'drink-morango-melancia',
    categoria: 'Drinks',
    nome: 'Drink de morango com melancia',
    descricao: 'Mix de morango e melancia, bem geladinho.',
    preco: 10,
    promocao: true,
    emoji: '🍉',
    foto: 'img/drink-morango.jpg'
  },
  {
    id: 'drink-morango-manga',
    categoria: 'Drinks',
    nome: 'Drink de morango com manga',
    descricao: 'Mix de morango e manga, feito na hora.',
    preco: 10,
    promocao: true,
    emoji: '🥭',
    foto: 'img/drink-morango.jpg'
  },
  {
    id: 'drink-abacaxi-hortela',
    categoria: 'Drinks',
    nome: 'Drink de abacaxi e hortelã',
    descricao: 'Abacaxi com hortelã, refrescante e geladinho.',
    preco: 10,
    promocao: true,
    emoji: '🍍',
    foto: 'img/drink-abacaxi.jpg'
  },
  {
    id: 'drink-abacaxi',
    categoria: 'Drinks',
    nome: 'Drink de abacaxi',
    descricao: 'Drink de abacaxi, feito na hora.',
    preco: 10,
    promocao: true,
    emoji: '🍍',
    foto: 'img/drink-abacaxi.jpg'
  },
  {
    id: 'drink-acai',
    categoria: 'Drinks',
    nome: 'Drink de açaí',
    descricao: 'Drink de açaí, bem geladinho. <span class="warn">Contém leite.</span>',
    preco: 10,
    promocao: true,
    emoji: '💜',
    foto: 'img/drink-acai.jpg'
  },
  {
    id: 'drink-manga',
    categoria: 'Drinks',
    nome: 'Drink de manga',
    descricao: 'Drink de manga, feito na hora e bem geladinho.',
    preco: 10,
    promocao: true,
    emoji: '🥭',
    foto: 'img/drink-manga.jpg'
  },
  {
    id: 'drink-kiwi-amarelo',
    categoria: 'Drinks',
    nome: 'Drink de kiwi amarelo',
    descricao: 'Drink de kiwi amarelo, feito na hora.',
    preco: 10,
    promocao: true,
    emoji: '💛',
    foto: 'img/drink-kiwi.jpg'
  },
  {
    id: 'drink-kiwi',
    categoria: 'Drinks',
    nome: 'Drink de kiwi',
    descricao: 'Drink de kiwi, feito na hora.',
    preco: 10,
    promocao: true,
    emoji: '🥝',
    foto: 'img/drink-kiwi.jpg'
  }
];


if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    WHATSAPP_NUMBER,
    STORE_ADDRESS, STORE_LAT, STORE_LON, STORE_GEOCODE_NOTE,
    FEE_BANDS, MAX_DELIVERY_KM,
    MENU, ACAI_TAMANHOS, ACAI_ACOMPANHAMENTOS, ACAI_BASES
  };
}
