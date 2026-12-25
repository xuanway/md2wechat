import {
  createElement, ArrowUpDown, Bold, Check, ChevronDown, CircleHelp, Clipboard, CloudCheck,
  Code, CodeXml, Copy, Download, Ellipsis, Expand, Eye, FileCode2, FileDown, FilePenLine,
  FilePlus2, FileText, Heading, Image, Italic, Keyboard, Link, List, ListOrdered, Maximize,
  Minimize, Minus, Monitor, Moon, PenLine, Plus, Quote, Redo2, RotateCcw, Search, Shrink,
  SlidersHorizontal, Smartphone, Strikethrough, Sun, Table2, Trash2, TriangleAlert, Undo2, Upload, X,
} from 'lucide'

const icons = {
  ArrowUpDown, Bold, Check, ChevronDown, CircleHelp, Clipboard, CloudCheck,
  Code, CodeXml, Copy, Download, Ellipsis, Expand, Eye, FileCode2, FileDown, FilePenLine,
  FilePlus2, FileText, Heading, Image, Italic, Keyboard, Link, List, ListOrdered, Maximize,
  Minimize, Minus, Monitor, Moon, PenLine, Plus, Quote, Redo2, RotateCcw, Search, Shrink,
  SlidersHorizontal, Smartphone, Strikethrough, Sun, Table2, Trash2, TriangleAlert, Undo2, Upload, X,
}

export function icon(name) {
  return createElement(icons[name], {
    class: 'glyph i-' + name, 'aria-hidden': true, 'stroke-width': 1.85,
  })
}
